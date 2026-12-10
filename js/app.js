/**
 * Hlavní aplikační orchestrátor: Integrovaný kavárenský systém (QR + POS)
 * Propojuje: store.js, auth.js, ui-qr.js, ui-pos.js, ui-kds.js
 */

import {
  ROLE_POPISKY,
  ziskejNeboVytvorTokenRelace,
  nactiStulZUrl,
  jeStulZamcenZUrl,
  nactiRoliZUrl,
  jeRolePrihlasena,
  overAPrihlasPin,
  odhlasRoli,
} from './auth.js';
import { renderQrPohled } from './ui-qr.js';
import { renderPosPohled, aktualizujPosSlaCasovace } from './ui-pos.js';
import { renderKdsPohled, aktualizujKdsCasovace } from './ui-kds.js';
import {
  KANALY_OBJEDNAVKY,
  METODY_PLATBY,
  STAVY_PLATBY,
  STAVY_OBJEDNAVKY,
  SLA_LIMIT_DEMO_MS,
  ziskejStav,
  ziskejSlaLimitMs,
  nastavSlaLimitMs,
  ziskejKatalogSDostupnosti,
  ziskejDetailObjednavky,
  prihlasOdberZmen,
  resetujDemoData,
  vytvorObjednavku,
  upravPolozkyObjednavky,
  zahajPlatbuSRezervaci,
  zpracujPlatbuAtomicky,
  zrusObjednavku,
  potvrdPripravuKDS,
  uzavriObjednavku,
  vyhodnotSLACasovace,
  vyhodnotExpirovaneRezervace,
  posunSLACasO10Minut,
  doplnSkladProduktu,
} from './store.js';

const STAVY_PO_DMN = new Set([
  STAVY_OBJEDNAVKY.V_PRIPRAVE,
  STAVY_OBJEDNAVKY.K_EXPRESNIMU_VYDEJI,
  STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI,
  STAVY_OBJEDNAVKY.PRIPRAVENA_K_VYDEJI,
  STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA,
]);

const vychoziQrStul = nactiStulZUrl();

const ui = {
  aktivniRole: nactiRoliZUrl(),
  qrStul: vychoziQrStul,
  tokenRelace: ziskejNeboVytvorTokenRelace(vychoziQrStul),
  qrKosik: [],
  qrChyba: null,
  qrChybaVyprodano: false,
  qrEditovanaObjednavkaId: null,
  qrModalMetoda: 'Online_karta', // 'Online_karta' | 'Apple_Pay' | 'Google_Pay'
  posZalozka: 'nova',
  posStul: 'S sebou',
  posMetoda: METODY_PLATBY.TERMINAL_POS,
  posKosik: [],
  posChyba: null,
  posChybaVyprodano: false,
  posEditovanaObjednavkaId: null,
  pinChyba: null,
  pinDraft: '',
  auditOtevren: false,
  modal: null,
};

// --- Pomocné funkce ---

function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCena(castka) {
  return `${Number(castka).toLocaleString('cs-CZ')} Kč`;
}

function formatCas(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('cs-CZ', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function zobrazToast(zprava) {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = zprava;
  container.appendChild(el);
  window.setTimeout(() => el.remove(), 4000);
}

function mapujQrMetoduNaDomenu(uiMetoda) {
  if (uiMetoda === 'Apple_Pay' || uiMetoda === 'Google_Pay') {
    return METODY_PLATBY.APPLE_GOOGLE_PAY;
  }
  return METODY_PLATBY.ONLINE_KARTA;
}

function maPristupKObjednavceQr(objednavka) {
  return Boolean(
    objednavka &&
      objednavka.kanal === KANALY_OBJEDNAVKY.QR &&
      objednavka.token_relace === ui.tokenRelace
  );
}

function maPristupKUctence(idObjednavky) {
  const detail = ziskejDetailObjednavky(idObjednavky);
  if (!detail) return false;
  if (ui.aktivniRole === 'pos' && jeRolePrihlasena('pos')) return true;
  if (ui.aktivniRole === 'kds' && jeRolePrihlasena('kds')) return true;
  return maPristupKObjednavceQr(detail.objednavka);
}

function sestavTextUctenky(detail) {
  const { objednavka, polozky, platby, uctenka } = detail;
  const uspesnaPlatba = platby.find((p) => p.stav_platby === STAVY_PLATBY.AUTORIZOVANA);
  return [
    '========================================',
    '        KAVÁRNA – QR + POS SYSTÉM       ',
    '========================================',
    `Účtenka č.:    #${uctenka.id_uctenky}`,
    `Objednávka:    #${objednavka.id_objednavky} (${objednavka.kanal})`,
    `Stůl / Výdej:  ${objednavka.cislo_stolu}`,
    `Datum a čas:   ${new Date(uctenka.datum_vystaveni).toLocaleString('cs-CZ')}`,
    `Forma:         ${uctenka.forma_doruceni}`,
    '----------------------------------------',
    ...polozky.map(
      (p) =>
        `${p.mnozstvi}x ${p.nazev_produktu} (${p.jednotkova_cena} Kč) = ${
          p.mnozstvi * p.jednotkova_cena
        } Kč${p.poznamka ? `\n   Pozn.: ${p.poznamka}` : ''}`
    ),
    '----------------------------------------',
    `CELKEM:        ${formatCena(objednavka.celkova_cena)}`,
    `Platba:        ${uspesnaPlatba ? uspesnaPlatba.metoda : '—'}`,
    `ID transakce:  ${uspesnaPlatba?.id_transakce_brany || 'Hotovost'}`,
    `Fiskální kód:  ${uctenka.fiskalni_kod}`,
    `DMN cesta:     ${objednavka.cesta_vyrizeni || '—'}`,
    '========================================',
  ].join('\n');
}

function stahniUctenkuTxt(idObjednavky) {
  if (!maPristupKUctence(idObjednavky)) {
    zobrazToast('Přístup zamítnut: nemáte oprávnění k této účtence (REQ-NF-04).');
    return;
  }
  const detail = ziskejDetailObjednavky(idObjednavky);
  if (!detail || !detail.uctenka) return;
  const blob = new Blob([sestavTextUctenky(detail)], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `uctenka-${detail.uctenka.fiskalni_kod}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

// --- Operace s košíkem ---

function pridejDoKosiku(kosik, idProduktu, maxDostupne) {
  const existujici = kosik.find((k) => k.id_produktu === idProduktu);
  const aktualniPocet = kosik
    .filter((k) => k.id_produktu === idProduktu)
    .reduce((sum, k) => sum + k.mnozstvi, 0);

  if (aktualniPocet >= maxDostupne) {
    zobrazToast('Nelze přidat více kusů, než je aktuálně dostupné na skladě.');
    return;
  }

  if (existujici) {
    existujici.mnozstvi += 1;
  } else {
    kosik.push({ id_produktu: idProduktu, mnozstvi: 1, poznamka: '' });
  }
}

function zmenMnozstviVKosiku(kosik, index, delta, katalog) {
  const polozka = kosik[index];
  if (!polozka) return;
  const produkt = katalog.find((p) => p.id_produktu === polozka.id_produktu);
  const nove = polozka.mnozstvi + delta;

  if (nove <= 0) {
    kosik.splice(index, 1);
    return;
  }
  // Kontrolu horního limitu skladu aplikuj jen při zvyšování množství (delta > 0)
  if (delta > 0 && produkt && nove > produkt.dostupne_kusy) {
    zobrazToast(`Na skladě zbývá pouze ${produkt.dostupne_kusy} ks položky ${produkt.nazev}.`);
    return;
  }
  polozka.mnozstvi = nove;
}

function odeberVyprodaneZKosiku(kosik, katalog) {
  const mapa = new Map(katalog.map((p) => [p.id_produktu, p]));
  const vycisteny = [];
  for (const item of kosik) {
    const prod = mapa.get(item.id_produktu);
    if (!prod || prod.dostupne_kusy <= 0) continue;
    vycisteny.push({
      ...item,
      mnozstvi: Math.min(item.mnozstvi, prod.dostupne_kusy),
    });
  }
  kosik.splice(0, kosik.length, ...vycisteny);
}

function najdiNedostupneVKosiku(kosik, katalog) {
  const mapa = new Map(katalog.map((p) => [p.id_produktu, p]));
  const soucty = new Map();
  for (const item of kosik) {
    soucty.set(item.id_produktu, (soucty.get(item.id_produktu) || 0) + item.mnozstvi);
  }
  const nedostupne = [];
  for (const [idProduktu, pozadovano] of soucty.entries()) {
    const prod = mapa.get(idProduktu);
    const dostupne = prod ? prod.dostupne_kusy : 0;
    if (!prod || dostupne < pozadovano) {
      nedostupne.push({
        nazev: prod ? prod.nazev : `Produkt #${idProduktu}`,
        dostupne,
      });
    }
  }
  return nedostupne;
}

// --- Procesní & DMN Audit Log (s RBAC izolací dle REQ-NF-04) ---

function urciKrokToBe(zaznam, obj) {
  if (zaznam.do === STAVY_OBJEDNAVKY.ROZPRACOVANA) {
    return obj.kanal === KANALY_OBJEDNAVKY.QR
      ? 'User Task: Vybrat dostupné položky (QR)'
      : 'User Task: Zadat objednávku v POS';
  }
  if (zaznam.do === STAVY_OBJEDNAVKY.CEKA_NA_PLATBU) {
    return obj.kanal === KANALY_OBJEDNAVKY.QR
      ? 'Service Task: Zpracovat online platbu (rezervace)'
      : 'User Task: Odeslat na POS terminál (rezervace)';
  }
  if (zaznam.do === STAVY_OBJEDNAVKY.NEZAPLACENA) {
    return 'Error Boundary Event: Platba zamítnuta / terminál selhal / timeout';
  }
  if (zaznam.do === STAVY_OBJEDNAVKY.NEDOKONCENA) {
    return 'End Event: Objednávka stornována / opuštěna';
  }
  if (zaznam.do === STAVY_OBJEDNAVKY.ZAPLACENA_PRIJATA) {
    return 'AND brána: Zaevidovat tržbu + Aktualizovat sklad';
  }
  if (
    zaznam.od === STAVY_OBJEDNAVKY.ZAPLACENA_PRIJATA &&
    [
      STAVY_OBJEDNAVKY.V_PRIPRAVE,
      STAVY_OBJEDNAVKY.K_EXPRESNIMU_VYDEJI,
      STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI,
    ].includes(zaznam.do)
  ) {
    return 'Business Rule Task: Určit cestu vyřízení (DMN)';
  }
  if (zaznam.od === STAVY_OBJEDNAVKY.V_PRIPRAVE && zaznam.do === STAVY_OBJEDNAVKY.V_PRIPRAVE) {
    return 'Timer Boundary Event (SLA): Odeslat upozornění o zpoždění';
  }
  if (zaznam.do === STAVY_OBJEDNAVKY.PRIPRAVENA_K_VYDEJI) {
    return 'Podproces: Připravit produkty – potvrzeno (KDS / UC-05)';
  }
  if (zaznam.do === STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA) {
    return 'User Task: Uzavřít objednávku v systému (UC-04)';
  }
  return 'Systémová událost';
}

function renderAuditLog(state) {
  const jeProvozPrihlasen =
    (ui.aktivniRole === 'pos' && jeRolePrihlasena('pos')) ||
    (ui.aktivniRole === 'kds' && jeRolePrihlasena('kds'));
  const jeProvozNeprihlasen =
    (ui.aktivniRole === 'pos' || ui.aktivniRole === 'kds') && !jeProvozPrihlasen;

  // REQ-NF-04: V QR pohledu zobrazit výhradně objednávky aktuální relace; v nepřihlášeném POS/KDS skrýt
  const viditelneObjednavky = jeProvozNeprihlasen
    ? []
    : ui.aktivniRole === 'qr'
    ? state.objednavky.filter((o) => maPristupKObjednavceQr(o))
    : state.objednavky;

  const zaznamy = [];
  for (const obj of viditelneObjednavky) {
    for (const h of obj.historie_stavu || []) {
      const ukazDmn = Boolean(obj.dmn_pravidlo_id && STAVY_PO_DMN.has(h.do));
      zaznamy.push({
        cas: h.cas,
        idObj: obj.id_objednavky,
        kanal: obj.kanal,
        krokToBe: urciKrokToBe(h, obj),
        od: h.od || '(Nová)',
        doStav: h.do,
        dmn: ukazDmn ? `DMN #${obj.dmn_pravidlo_id}: ${obj.cesta_vyrizeni}` : null,
        duvod: h.duvod,
      });
    }
  }

  zaznamy.sort((a, b) => Date.parse(b.cas) - Date.parse(a.cas));

  document.getElementById('audit-count').textContent = String(zaznamy.length);
  const panel = document.getElementById('audit-panel');
  const toggle = document.getElementById('audit-toggle');
  const chevron = document.getElementById('audit-chevron');

  panel.classList.toggle('hidden', !ui.auditOtevren);
  toggle.setAttribute('aria-expanded', String(ui.auditOtevren));
  chevron.textContent = ui.auditOtevren ? '▼' : '▲';

  const listEl = document.getElementById('audit-list');
  if (jeProvozNeprihlasen) {
    listEl.innerHTML =
      '<div class="muted">Pro zobrazení provozního Audit Logu se nejprve přihlaste PINem role (REQ-NF-04).</div>';
    return;
  }

  if (zaznamy.length === 0) {
    listEl.innerHTML =
      ui.aktivniRole === 'qr'
        ? '<div class="muted">Zatím neproběhly žádné transakce ve vaší relaci stolu.</div>'
        : '<div class="muted">Zatím neproběhly žádné transakce.</div>';
    return;
  }

  listEl.innerHTML = zaznamy
    .map(
      (z) => `
      <div class="audit-row">
        <span class="audit-time">${formatCas(z.cas)}</span>
        <strong>Obj. #${z.idObj} (${esc(z.kanal)})</strong>
        <span class="badge badge-state">${esc(z.od)} → ${esc(z.doStav)}</span>
        <span>${esc(z.krokToBe)}</span>
        ${z.dmn ? `<span class="badge badge-dmn">${esc(z.dmn)}</span>` : ''}
        <span class="muted">${esc(z.duvod)}</span>
      </div>
    `
    )
    .join('');
}

// --- Modální okna (Souhrn QR, Platební brána, POS terminál, Účtenka) ---

function renderModal() {
  const modalRoot = document.getElementById('modal-root');
  if (!ui.modal) {
    modalRoot.classList.add('hidden');
    modalRoot.innerHTML = '';
    return;
  }

  let html = '';

  if (ui.modal.typ === 'qr-summary') {
    const katalog = ziskejKatalogSDostupnosti(ui.qrEditovanaObjednavkaId);
    const mapa = new Map(katalog.map((p) => [p.id_produktu, p]));
    const celkem = ui.qrKosik.reduce((sum, item) => {
      const prod = mapa.get(item.id_produktu);
      return sum + (prod ? prod.cena * item.mnozstvi : 0);
    }, 0);

    html = `
      <div class="modal-box">
        <h3>Souhrn objednávky před platbou (UC-01 → UC-02)</h3>
        <p class="muted">
          Stůl: <strong>${esc(ui.qrStul)}</strong> · Relace: <code>${esc(ui.tokenRelace)}</code>
        </p>
        <ul class="order-items-list" style="margin: 10px 0;">
          ${ui.qrKosik
            .map((item) => {
              const p = mapa.get(item.id_produktu);
              if (!p) return '';
              return `
                <li>
                  <span>
                    ${item.mnozstvi}× ${esc(p.nazev)}
                    ${item.poznamka ? `<span class="item-note">Pozn.: ${esc(item.poznamka)}</span>` : ''}
                  </span>
                  <span>${formatCena(p.cena * item.mnozstvi)}</span>
                </li>
              `;
            })
            .join('')}
        </ul>
        <div class="cart-total">
          <span>Celkem k úhradě</span>
          <span>${formatCena(celkem)}</span>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-action="modal-close">
            Zpět do košíku
          </button>
          <button type="button" class="btn btn-primary" data-action="qr-checkout">
            Potvrdit a zaplatit online
          </button>
        </div>
      </div>
    `;
  } else if (ui.modal.typ === 'qr-gateway') {
    const detail = ziskejDetailObjednavky(ui.modal.idObjednavky);
    if (!detail || detail.objednavka.stav !== STAVY_OBJEDNAVKY.CEKA_NA_PLATBU) {
      ui.modal = null;
      return renderModal();
    }
    html = `
      <div class="modal-box">
        <h3>Online platební brána (Simulace UC-02)</h3>
        <p class="muted">
          Objednávka #${detail.objednavka.id_objednavky} · ${esc(detail.objednavka.cislo_stolu)} ·
          Stav: <span class="badge badge-state">${esc(detail.objednavka.stav)}</span>
        </p>
        <p><strong>Částka k autorizaci: ${formatCena(detail.objednavka.celkova_cena)}</strong></p>

        <label style="display:block; margin-top:10px;">
          <span class="muted">Platební metoda (REQ-F-03)</span>
          <select id="modal-qr-method" class="select input-full" style="margin-top:4px;">
            <option value="Online_karta" ${ui.qrModalMetoda === 'Online_karta' ? 'selected' : ''}>Platební karta (Online)</option>
            <option value="Apple_Pay" ${ui.qrModalMetoda === 'Apple_Pay' ? 'selected' : ''}>Apple Pay</option>
            <option value="Google_Pay" ${ui.qrModalMetoda === 'Google_Pay' ? 'selected' : ''}>Google Pay</option>
          </select>
        </label>

        <div style="margin-top:12px; padding-top:10px; border-top:1px solid var(--border);">
          <div class="muted" style="margin-bottom:6px;">Výsledek simulované platební brány (Výjimka A / AC-04):</div>
          <div class="modal-actions" style="margin-top:6px;">
            <button type="button" class="btn btn-danger" data-action="modal-qr-reject">
              Simulovat zamítnutí platby
            </button>
            <button type="button" class="btn btn-success" data-action="modal-qr-approve">
              Schválit platbu
            </button>
          </div>
        </div>
      </div>
    `;
  } else if (ui.modal.typ === 'pos-terminal') {
    const detail = ziskejDetailObjednavky(ui.modal.idObjednavky);
    if (!detail || detail.objednavka.stav !== STAVY_OBJEDNAVKY.CEKA_NA_PLATBU) {
      ui.modal = null;
      return renderModal();
    }
    html = `
      <div class="modal-box">
        <h3>POS platební terminál (Simulace UC-03)</h3>
        <p class="muted">
          Objednávka #${detail.objednavka.id_objednavky} · ${esc(detail.objednavka.cislo_stolu)} ·
          Stav: <span class="badge badge-state">${esc(detail.objednavka.stav)}</span>
        </p>
        <p><strong>Částka na terminálu: ${formatCena(detail.objednavka.celkova_cena)}</strong></p>
        <div class="modal-actions">
          <button type="button" class="btn btn-danger" data-action="modal-pos-reject">
            Simulovat chybu terminálu
          </button>
          <button type="button" class="btn btn-success" data-action="modal-pos-approve">
            Terminál: Schválit platbu
          </button>
        </div>
      </div>
    `;
  } else if (ui.modal.typ === 'pos-terminal-error') {
    const detail = ziskejDetailObjednavky(ui.modal.idObjednavky);
    if (!detail) {
      ui.modal = null;
      return renderModal();
    }
    html = `
      <div class="modal-box">
        <h3>Chyba platebního terminálu (UC-03 alt. 3a)</h3>
        <div class="alert alert-danger" style="margin-top:8px;">
          Platba na terminálu pro objednávku <strong>#${detail.objednavka.id_objednavky}</strong>
          (${formatCena(detail.objednavka.celkova_cena)}) selhala.
          Sklad nebyl odečten (rezervace uvolněna), stav: <span class="badge badge-state">${esc(detail.objednavka.stav)}</span>.
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-success" data-action="pos-switch-cash" data-order-id="${detail.objednavka.id_objednavky}">
            Přepnout na Hotovost a dokončit
          </button>
          <button type="button" class="btn btn-primary" data-action="pos-retry-terminal" data-order-id="${detail.objednavka.id_objednavky}">
            Opakovat terminál
          </button>
          <button type="button" class="btn btn-danger" data-action="pos-cancel-order" data-order-id="${detail.objednavka.id_objednavky}">
            Stornovat
          </button>
          <button type="button" class="btn btn-ghost" data-action="modal-close">
            Zavřít
          </button>
        </div>
      </div>
    `;
  } else if (ui.modal.typ === 'receipt') {
    const detail = ziskejDetailObjednavky(ui.modal.idObjednavky);
    if (!detail || !detail.uctenka || !maPristupKUctence(ui.modal.idObjednavky)) {
      ui.modal = null;
      return renderModal();
    }
    const jeOkamzityPult =
      detail.objednavka.stav === STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI &&
      ui.aktivniRole === 'pos' &&
      jeRolePrihlasena('pos');
    const jeTistenaPos = detail.objednavka.kanal === KANALY_OBJEDNAVKY.PULT;

    html = `
      <div class="modal-box receipt-modal-box">
        <h3>${
          detail.objednavka.kanal === KANALY_OBJEDNAVKY.QR
            ? 'Elektronická účtenka (QR)'
            : 'Náhled tištěné účtenky (POS)'
        }</h3>
        <pre class="receipt-pre">${esc(sestavTextUctenky(detail))}</pre>
        ${
          jeOkamzityPult
            ? `<div class="alert alert-info" style="margin-top:10px;">
                 DMN pravidlo #2: <strong>Okamžitý výdej u pultu</strong> – objednávka neobsahuje nápoj.
               </div>`
            : ''
        }
        <div class="modal-actions no-print">
          ${
            jeOkamzityPult
              ? `<button type="button" class="btn btn-success" data-action="modal-close-pult-order" data-order-id="${detail.objednavka.id_objednavky}">
                   Vydáno u pultu a uzavřít
                 </button>`
              : ''
          }
          ${
            jeTistenaPos
              ? `<button type="button" class="btn" data-action="print-receipt">
                   Vytisknout
                 </button>`
              : ''
          }
          <button type="button" class="btn" data-action="download-receipt" data-order-id="${detail.objednavka.id_objednavky}">
            Stáhnout .txt
          </button>
          <button type="button" class="btn btn-primary" data-action="modal-close">
            Zavřít
          </button>
        </div>
      </div>
    `;
  }

  modalRoot.innerHTML = html;
  modalRoot.classList.remove('hidden');
}

// --- Hlavní vykreslení se zachováním fokusu a rozpracovaných vstupů ---

function zachytFokusVstupu() {
  const el = document.activeElement;
  if (!el) return null;
  if (el.id === 'pin-input') {
    ui.pinDraft = el.value;
    return { typ: 'pin', start: el.selectionStart, end: el.selectionEnd };
  }
  if (el.dataset?.noteRole) {
    return {
      typ: 'note',
      role: el.dataset.noteRole,
      idx: el.dataset.idx,
      start: el.selectionStart,
      end: el.selectionEnd,
    };
  }
  return null;
}

function obnovFokusVstupu(snapshot) {
  if (!snapshot) return;
  let target = null;
  if (snapshot.typ === 'pin') {
    target = document.getElementById('pin-input');
  } else if (snapshot.typ === 'note') {
    target = document.querySelector(
      `input[data-note-role="${snapshot.role}"][data-idx="${snapshot.idx}"]`
    );
  }
  if (target) {
    target.focus();
    if (typeof snapshot.start === 'number' && typeof snapshot.end === 'number') {
      try {
        target.setSelectionRange(snapshot.start, snapshot.end);
      } catch (_err) {
        // Některé typy vstupů nemusí podporovat setSelectionRange
      }
    }
  }
}

function renderVse() {
  const fokusSnapshot = zachytFokusVstupu();
  const state = ziskejStav();

  document.getElementById('active-role-badge').textContent = `Role: ${ROLE_POPISKY[ui.aktivniRole]}`;
  document.querySelectorAll('.role-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.role === ui.aktivniRole);
  });

  const slaSelect = document.getElementById('sla-mode-select');
  if (slaSelect) {
    slaSelect.value = String(ziskejSlaLimitMs());
  }

  const root = document.getElementById('app-root');
  if (ui.aktivniRole === 'qr') {
    root.innerHTML = renderQrPohled(state, ui);
  } else if (ui.aktivniRole === 'pos') {
    root.innerHTML = renderPosPohled(state, ui);
  } else {
    root.innerHTML = renderKdsPohled(state, ui);
  }

  renderModal();
  renderAuditLog(state);
  obnovFokusVstupu(fokusSnapshot);
}

// --- Akce checkoutu ---

function otevriQrSouhrn() {
  ui.qrChyba = null;
  ui.qrChybaVyprodano = false;
  if (ui.qrKosik.length === 0) return;

  // UC-01 alt. 4a: kontrola skladu již při přechodu k souhrnu před platbou
  const katalog = ziskejKatalogSDostupnosti(ui.qrEditovanaObjednavkaId);
  const nedostupne = najdiNedostupneVKosiku(ui.qrKosik, katalog);
  if (nedostupne.length > 0) {
    ui.qrChybaVyprodano = true;
    ui.qrChyba = `Nelze přejít k platbě – položka se mezitím vyprodala: ${nedostupne
      .map((n) => `${n.nazev} (dostupné: ${n.dostupne} ks)`)
      .join(', ')}. Odeberte prosím vyprodanou položku z košíku.`;
    renderVse();
    return;
  }

  ui.modal = { typ: 'qr-summary' };
  renderModal();
}

function zpracujQrCheckout() {
  ui.qrChyba = null;
  ui.qrChybaVyprodano = false;
  if (ui.qrKosik.length === 0) return;

  let idObjednavky = ui.qrEditovanaObjednavkaId;
  if (idObjednavky) {
    const uprava = upravPolozkyObjednavky(idObjednavky, ui.qrKosik, {
      cisloStolu: ui.qrStul,
    });
    if (!uprava.ok) {
      ui.modal = null;
      ui.qrChybaVyprodano = true;
      ui.qrChyba = `Platbu nelze spustit – položka se mezitím vyprodala: ${uprava.nedostupnePolozky
        .map((n) => `${n.nazev} (dostupné: ${n.dostupne} ks)`)
        .join(', ')}. Odeberte prosím vyprodanou položku z košíku.`;
      renderVse();
      return;
    }
  } else {
    const vytvorena = vytvorObjednavku({
      kanal: KANALY_OBJEDNAVKY.QR,
      cisloStolu: ui.qrStul,
      tokenRelace: ui.tokenRelace,
      polozky: ui.qrKosik,
    });
    if (!vytvorena.ok) {
      ui.modal = null;
      ui.qrChybaVyprodano = true;
      ui.qrChyba = `Platbu nelze spustit – poslední kus se mezitím vyprodal: ${vytvorena.nedostupnePolozky
        .map((n) => `${n.nazev} (dostupné: ${n.dostupne} ks)`)
        .join(', ')}. Odeberte prosím vyprodanou položku z košíku.`;
      renderVse();
      return;
    }
    idObjednavky = vytvorena.objednavka.id_objednavky;
  }

  const rezervace = zahajPlatbuSRezervaci(idObjednavky);
  if (!rezervace.ok) {
    ui.modal = null;
    ui.qrChybaVyprodano = true;
    ui.qrChyba = `Platbu nelze spustit – položka se mezitím vyprodala: ${rezervace.nedostupnePolozky
      .map((n) => n.nazev)
      .join(', ')}. Odeberte ji z košíku.`;
    renderVse();
    return;
  }

  ui.qrEditovanaObjednavkaId = null;
  ui.modal = { typ: 'qr-gateway', idObjednavky };
  renderVse();
}

function zpracujPosSubmit() {
  ui.posChyba = null;
  ui.posChybaVyprodano = false;
  if (ui.posKosik.length === 0) return;

  const t0 = performance.now();
  let idObj = ui.posEditovanaObjednavkaId;

  if (idObj) {
    const uprava = upravPolozkyObjednavky(idObj, ui.posKosik, {
      cisloStolu: ui.posStul,
    });
    if (!uprava.ok) {
      ui.posChybaVyprodano = true;
      ui.posChyba = `Nedostatečná zásoba na skladě: ${uprava.nedostupnePolozky
        .map((n) => `${n.nazev} (volné: ${n.dostupne} ks)`)
        .join(', ')}.`;
      renderVse();
      return;
    }
  } else {
    const vytvorena = vytvorObjednavku({
      kanal: KANALY_OBJEDNAVKY.PULT,
      cisloStolu: ui.posStul,
      polozky: ui.posKosik,
    });

    if (!vytvorena.ok) {
      ui.posChybaVyprodano = true;
      ui.posChyba = `Nedostatečná zásoba na skladě: ${vytvorena.nedostupnePolozky
        .map((n) => `${n.nazev} (volné: ${n.dostupne} ks)`)
        .join(', ')}.`;
      renderVse();
      return;
    }
    idObj = vytvorena.objednavka.id_objednavky;
  }

  if (ui.posMetoda === METODY_PLATBY.HOTOVOST) {
    const vysledek = zpracujPlatbuAtomicky(idObj, {
      metoda: METODY_PLATBY.HOTOVOST,
      vysledek: STAVY_PLATBY.AUTORIZOVANA,
    });
    const odezvaMs = (performance.now() - t0).toFixed(1);
    if (!vysledek.ok) {
      ui.posChybaVyprodano = true;
      ui.posChyba = 'Platbu hotovostí nelze dokončit – nedostatečný sklad.';
      renderVse();
      return;
    }
    ui.posEditovanaObjednavkaId = null;
    ui.posKosik = [];
    ui.modal = { typ: 'receipt', idObjednavky: idObj };
    zobrazToast(`Pultová objednávka #${idObj} zaevidována (${odezvaMs} ms < 500 ms).`);
    renderVse();
    return;
  }

  const rezervace = zahajPlatbuSRezervaci(idObj);
  if (!rezervace.ok) {
    ui.posChybaVyprodano = true;
    ui.posChyba = `Nelze rezervovat sklad pro: ${rezervace.nedostupnePolozky
      .map((n) => n.nazev)
      .join(', ')}.`;
    renderVse();
    return;
  }

  ui.posEditovanaObjednavkaId = null;
  ui.posKosik = [];
  ui.modal = { typ: 'pos-terminal', idObjednavky: idObj };
  renderVse();
}

function nactiObjednavkuDoQrKosiku(idObjednavky) {
  const detail = ziskejDetailObjednavky(idObjednavky);
  if (!detail) return;
  ui.qrEditovanaObjednavkaId = idObjednavky;
  ui.qrKosik = detail.polozky.map((p) => ({
    id_produktu: p.id_produktu,
    mnozstvi: p.mnozstvi,
    poznamka: p.poznamka || '',
  }));
}

function nactiObjednavkuDoPosKosiku(idObjednavky) {
  const detail = ziskejDetailObjednavky(idObjednavky);
  if (!detail) return;
  ui.posEditovanaObjednavkaId = idObjednavky;
  ui.posStul = detail.objednavka.cislo_stolu || 'S sebou';
  ui.posKosik = detail.polozky.map((p) => ({
    id_produktu: p.id_produktu,
    mnozstvi: p.mnozstvi,
    poznamka: p.poznamka || '',
  }));
}

// --- Delegace událostí ---

document.addEventListener('click', (event) => {
  const roleBtn = event.target.closest('.role-btn');
  if (roleBtn) {
    ui.aktivniRole = roleBtn.dataset.role;
    ui.pinChyba = null;
    ui.pinDraft = '';
    ui.modal = null;
    renderVse();
    return;
  }

  if (event.target.closest('#audit-toggle')) {
    ui.auditOtevren = !ui.auditOtevren;
    renderAuditLog(ziskejStav());
    return;
  }

  if (event.target.closest('#btn-reset-demo')) {
    resetujDemoData();
    ui.qrKosik = [];
    ui.posKosik = [];
    ui.qrChyba = null;
    ui.qrChybaVyprodano = false;
    ui.posChyba = null;
    ui.posChybaVyprodano = false;
    ui.qrEditovanaObjednavkaId = null;
    ui.posEditovanaObjednavkaId = null;
    ui.modal = null;
    zobrazToast('Demo data byla obnovena do výchozího stavu.');
    renderVse();
    return;
  }

  if (event.target.closest('#btn-sim-sla')) {
    const res = posunSLACasO10Minut();
    if (res.noveZpozdene.length > 0) {
      zobrazToast(`Posun +10 min SLA: zpožděny objednávky #${res.noveZpozdene.join(', #')}.`);
    } else {
      zobrazToast('Posun +10 min SLA: žádná aktivní objednávka ve stavu V_priprave.');
    }
    renderVse();
    return;
  }

  const btn = event.target.closest('[data-action]');
  if (!btn) return;

  const action = btn.dataset.action;
  const orderId = Number(btn.dataset.orderId);
  const productId = Number(btn.dataset.productId);
  const idx = Number(btn.dataset.idx);
  const delta = Number(btn.dataset.delta);

  // Vynucení RBAC na úrovni akcí (REQ-NF-04)
  const jePosAkce =
    action.startsWith('pos-') ||
    action.startsWith('modal-pos-') ||
    action === 'modal-close-pult-order';
  if (jePosAkce && !jeRolePrihlasena('pos')) {
    zobrazToast('Přístup zamítnut: vyžadováno přihlášení role Obsluha (POS).');
    renderVse();
    return;
  }

  if (action === 'kds-done' && !jeRolePrihlasena('kds')) {
    zobrazToast('Přístup zamítnut: vyžadováno přihlášení role Barista (KDS).');
    renderVse();
    return;
  }

  try {
    switch (action) {
      case 'qr-add': {
        const katalog = ziskejKatalogSDostupnosti(ui.qrEditovanaObjednavkaId);
        const prod = katalog.find((p) => p.id_produktu === productId);
        if (prod && !prod.vyprodano) {
          pridejDoKosiku(ui.qrKosik, productId, prod.dostupne_kusy);
          ui.qrChyba = null;
          ui.qrChybaVyprodano = false;
          renderVse();
        }
        break;
      }
      case 'qr-qty':
        zmenMnozstviVKosiku(ui.qrKosik, idx, delta, ziskejKatalogSDostupnosti(ui.qrEditovanaObjednavkaId));
        ui.qrChyba = null;
        ui.qrChybaVyprodano = false;
        renderVse();
        break;
      case 'qr-remove':
        ui.qrKosik.splice(idx, 1);
        ui.qrChyba = null;
        ui.qrChybaVyprodano = false;
        renderVse();
        break;
      case 'qr-prune-soldout':
        odeberVyprodaneZKosiku(ui.qrKosik, ziskejKatalogSDostupnosti(ui.qrEditovanaObjednavkaId));
        ui.qrChyba = null;
        ui.qrChybaVyprodano = false;
        zobrazToast('Vyprodané položky byly odebrány z košíku.');
        renderVse();
        break;
      case 'qr-review':
        otevriQrSouhrn();
        break;
      case 'qr-checkout':
        zpracujQrCheckout();
        break;
      case 'qr-resume-pay': {
        const detail = ziskejDetailObjednavky(orderId);
        if (!detail || !maPristupKObjednavceQr(detail.objednavka)) {
          zobrazToast('Přístup zamítnut: cizí objednávka.');
          break;
        }
        ui.modal = { typ: 'qr-gateway', idObjednavky: orderId };
        renderModal();
        break;
      }
      case 'qr-retry-pay': {
        const detail = ziskejDetailObjednavky(orderId);
        if (!detail || !maPristupKObjednavceQr(detail.objednavka)) {
          zobrazToast('Přístup zamítnut: cizí objednávka.');
          break;
        }
        const rez = zahajPlatbuSRezervaci(orderId);
        if (!rez.ok) {
          ui.qrChybaVyprodano = true;
          ui.qrChyba = `Při opakování platby se vyprodala položka: ${rez.nedostupnePolozky
            .map((n) => n.nazev)
            .join(', ')}. Objednávka byla vrácena do úpravy košíku.`;
          nactiObjednavkuDoQrKosiku(orderId);
          renderVse();
        } else {
          ui.modal = { typ: 'qr-gateway', idObjednavky: orderId };
          renderVse();
        }
        break;
      }
      case 'qr-cancel-order': {
        const detail = ziskejDetailObjednavky(orderId);
        if (!detail || !maPristupKObjednavceQr(detail.objednavka)) {
          zobrazToast('Přístup zamítnut: cizí objednávka.');
          break;
        }
        zrusObjednavku(orderId, 'Zákazník zrušil nezaplacenou nebo rozpracovanou QR objednávku');
        if (ui.qrEditovanaObjednavkaId === orderId) {
          ui.qrEditovanaObjednavkaId = null;
          ui.qrKosik = [];
          ui.qrChyba = null;
          ui.qrChybaVyprodano = false;
        }
        zobrazToast(`Objednávka #${orderId} byla ukončena ve stavu Nedokoncena.`);
        renderVse();
        break;
      }

      case 'modal-qr-approve': {
        const metodaSelect = document.getElementById('modal-qr-method');
        const uiMetoda = metodaSelect ? metodaSelect.value : ui.qrModalMetoda;
        ui.qrModalMetoda = uiMetoda;
        const metoda = mapujQrMetoduNaDomenu(uiMetoda);
        const idObj = ui.modal.idObjednavky;
        const res = zpracujPlatbuAtomicky(idObj, {
          metoda,
          vysledek: STAVY_PLATBY.AUTORIZOVANA,
        });
        ui.modal = null;
        if (res.ok) {
          ui.qrKosik = [];
          zobrazToast(`Zaplaceno! DMN #${res.dmn.pravidloId}: ${res.dmn.cestaVyrizeni}`);
        } else {
          ui.qrChyba = 'Transakce byla odmítnuta z důvodu vyprodání posledního kusu.';
        }
        renderVse();
        break;
      }
      case 'modal-qr-reject': {
        const metodaSelect = document.getElementById('modal-qr-method');
        const uiMetoda = metodaSelect ? metodaSelect.value : ui.qrModalMetoda;
        ui.qrModalMetoda = uiMetoda;
        const metoda = mapujQrMetoduNaDomenu(uiMetoda);
        const idObj = ui.modal.idObjednavky;
        zpracujPlatbuAtomicky(idObj, {
          metoda,
          vysledek: STAVY_PLATBY.ZAMITNUTA,
          duvodZamitnuti: 'Simulované zamítnutí online platební bránou',
        });
        ui.modal = null;
        ui.qrKosik = [];
        zobrazToast(`Platba objednávky #${idObj} byla zamítnuta (stav Nezaplacena).`);
        renderVse();
        break;
      }

      case 'pos-tab':
        ui.posZalozka = btn.dataset.tab;
        renderVse();
        break;
      case 'pos-add': {
        const katalog = ziskejKatalogSDostupnosti(ui.posEditovanaObjednavkaId);
        const prod = katalog.find((p) => p.id_produktu === productId);
        if (prod && !prod.vyprodano) {
          pridejDoKosiku(ui.posKosik, productId, prod.dostupne_kusy);
          ui.posChyba = null;
          ui.posChybaVyprodano = false;
          renderVse();
        }
        break;
      }
      case 'pos-qty':
        zmenMnozstviVKosiku(ui.posKosik, idx, delta, ziskejKatalogSDostupnosti(ui.posEditovanaObjednavkaId));
        ui.posChyba = null;
        ui.posChybaVyprodano = false;
        renderVse();
        break;
      case 'pos-remove':
        ui.posKosik.splice(idx, 1);
        ui.posChyba = null;
        ui.posChybaVyprodano = false;
        renderVse();
        break;
      case 'pos-prune-soldout':
        odeberVyprodaneZKosiku(ui.posKosik, ziskejKatalogSDostupnosti(ui.posEditovanaObjednavkaId));
        ui.posChyba = null;
        ui.posChybaVyprodano = false;
        zobrazToast('Vyprodané položky byly odebrány z pultového účtu.');
        renderVse();
        break;
      case 'pos-edit-draft':
        nactiObjednavkuDoPosKosiku(orderId);
        ui.posChyba = null;
        ui.posChybaVyprodano = false;
        renderVse();
        break;
      case 'pos-submit':
        zpracujPosSubmit();
        break;
      case 'pos-resume-terminal':
        ui.modal = { typ: 'pos-terminal', idObjednavky: orderId };
        renderModal();
        break;
      case 'modal-pos-approve': {
        const t0 = performance.now();
        const idObj = ui.modal.idObjednavky;
        const res = zpracujPlatbuAtomicky(idObj, {
          metoda: METODY_PLATBY.TERMINAL_POS,
          vysledek: STAVY_PLATBY.AUTORIZOVANA,
        });
        const odezvaMs = (performance.now() - t0).toFixed(1);
        if (res.ok) {
          ui.modal = { typ: 'receipt', idObjednavky: idObj };
          zobrazToast(`Terminál schválil #${idObj} (${odezvaMs} ms) → ${res.dmn.cestaVyrizeni}`);
        } else {
          ui.modal = null;
          ui.posChyba = 'Platbu nelze dokončit – nedostatečný sklad.';
        }
        renderVse();
        break;
      }
      case 'modal-pos-reject': {
        const idObj = ui.modal.idObjednavky;
        zpracujPlatbuAtomicky(idObj, {
          metoda: METODY_PLATBY.TERMINAL_POS,
          vysledek: STAVY_PLATBY.ZAMITNUTA,
          duvodZamitnuti: 'Simulovaná chyba POS platebního terminálu',
        });
        ui.modal = { typ: 'pos-terminal-error', idObjednavky: idObj };
        zobrazToast(`POS terminál nahlásil chybu u #${idObj} (stav Nezaplacena).`);
        renderVse();
        break;
      }
      case 'pos-retry-terminal': {
        const rez = zahajPlatbuSRezervaci(orderId);
        if (!rez.ok) {
          ui.modal = null;
          ui.posChybaVyprodano = true;
          ui.posChyba = `Položka se mezitím vyprodala (${rez.nedostupnePolozky
            .map((n) => n.nazev)
            .join(', ')}). Objednávka #${orderId} byla vrácena do pultového účtu k úpravě či stornu.`;
          nactiObjednavkuDoPosKosiku(orderId);
          renderVse();
        } else {
          ui.modal = { typ: 'pos-terminal', idObjednavky: orderId };
          renderVse();
        }
        break;
      }
      case 'pos-switch-cash': {
        const t0 = performance.now();
        const res = zpracujPlatbuAtomicky(orderId, {
          metoda: METODY_PLATBY.HOTOVOST,
          vysledek: STAVY_PLATBY.AUTORIZOVANA,
        });
        const odezvaMs = (performance.now() - t0).toFixed(1);
        if (!res.ok) {
          ui.modal = null;
          ui.posChybaVyprodano = true;
          ui.posChyba = `Nelze přepnout na hotovost – vyprodáno: ${res.nedostupnePolozky
            .map((n) => n.nazev)
            .join(', ')}. Objednávka #${orderId} byla vrácena do pultového účtu k úpravě či stornu.`;
          nactiObjednavkuDoPosKosiku(orderId);
        } else {
          ui.posEditovanaObjednavkaId = null;
          ui.modal = { typ: 'receipt', idObjednavky: orderId };
          zobrazToast(`Objednávka #${orderId} přepnuta na Hotovost a dokončena (${odezvaMs} ms).`);
        }
        renderVse();
        break;
      }
      case 'pos-cancel-order':
        zrusObjednavku(orderId, 'Obsluha stornovala nezaplacenou nebo rozpracovanou pultovou objednávku');
        if (ui.posEditovanaObjednavkaId === orderId) {
          ui.posEditovanaObjednavkaId = null;
          ui.posKosik = [];
          ui.posChyba = null;
          ui.posChybaVyprodano = false;
        }
        ui.modal = null;
        zobrazToast(`Objednávka #${orderId} byla stornována (Nedokoncena).`);
        renderVse();
        break;
      case 'pos-close-order':
        uzavriObjednavku(orderId);
        zobrazToast(`Objednávka #${orderId} uzavřena (Uzavrena_Archivovana).`);
        renderVse();
        break;
      case 'modal-close-pult-order':
        uzavriObjednavku(orderId);
        ui.modal = null;
        zobrazToast(`Pultový dezert #${orderId} ihned vydán a uzavřen.`);
        renderVse();
        break;
      case 'pos-restock': {
        const qty = Number(btn.dataset.qty);
        const prod = doplnSkladProduktu(productId, qty);
        zobrazToast(`Doplněno +${qty} ks pro ${prod.nazev} (nově ${prod.skladova_zasoba} ks).`);
        renderVse();
        break;
      }

      case 'kds-done':
        potvrdPripravuKDS(orderId);
        zobrazToast(`Objednávka #${orderId} hotova → SLA zastaveno, přesunuto Obsluze.`);
        renderVse();
        break;

      case 'view-receipt':
        if (!maPristupKUctence(orderId)) {
          zobrazToast('Přístup zamítnut: nemáte oprávnění k této účtence (REQ-NF-04).');
          break;
        }
        ui.modal = { typ: 'receipt', idObjednavky: orderId };
        renderModal();
        break;
      case 'download-receipt':
        stahniUctenkuTxt(orderId);
        break;
      case 'print-receipt':
        window.print();
        break;
      case 'modal-close':
        ui.modal = null;
        renderModal();
        break;
      case 'logout':
        odhlasRoli(btn.dataset.role);
        ui.pinDraft = '';
        zobrazToast(`Role ${ROLE_POPISKY[btn.dataset.role]} byla odhlášena.`);
        renderVse();
        break;
      default:
        break;
    }
  } catch (err) {
    console.error(err);
    zobrazToast(`Chyba: ${err.message}`);
  }
});

document.addEventListener('change', (event) => {
  if (event.target.id === 'qr-table-select') {
    if (jeStulZamcenZUrl()) return;
    ui.qrStul = event.target.value;
    if (!ui.qrEditovanaObjednavkaId) {
      ui.tokenRelace = ziskejNeboVytvorTokenRelace(ui.qrStul);
    }
    renderVse();
  } else if (event.target.id === 'modal-qr-method') {
    ui.qrModalMetoda = event.target.value;
  } else if (event.target.id === 'pos-table-select') {
    ui.posStul = event.target.value;
  } else if (event.target.id === 'pos-method-select') {
    ui.posMetoda = event.target.value;
    renderVse();
  } else if (event.target.id === 'sla-mode-select') {
    const novyLimit = Number(event.target.value);
    nastavSlaLimitMs(novyLimit);
    zobrazToast(
      novyLimit === SLA_LIMIT_DEMO_MS
        ? 'SLA limit přepnut na Demo režim (10 sekund).'
        : 'SLA limit přepnut na Reálný režim (10 minut).'
    );
    renderVse();
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'pin-input') {
    ui.pinDraft = event.target.value;
    return;
  }
  const role = event.target.dataset?.noteRole;
  if (!role) return;
  const idx = Number(event.target.dataset.idx);
  const kosik = role === 'qr' ? ui.qrKosik : ui.posKosik;
  if (kosik[idx]) {
    kosik[idx].poznamka = event.target.value;
  }
});

document.addEventListener('submit', (event) => {
  if (event.target.id !== 'pin-form') return;
  event.preventDefault();
  const role = event.target.dataset.role;
  const zadanyPin = document.getElementById('pin-input')?.value || '';
  const vysledek = overAPrihlasPin(role, zadanyPin);

  if (vysledek.ok) {
    ui.pinChyba = null;
    ui.pinDraft = '';
    zobrazToast(`Přihlášení do role ${ROLE_POPISKY[role]} úspěšné.`);
  } else {
    ui.pinChyba = vysledek.chyba;
    ui.pinDraft = '';
  }
  renderVse();
});

prihlasOdberZmen((_state, meta) => {
  if (meta.zdroj !== 'local') {
    renderVse();
  }
});

// Živé 1s hlídání SLA i expirace dočasných rezervací skladu
window.setInterval(() => {
  const rez = vyhodnotExpirovaneRezervace();
  const sla = vyhodnotSLACasovace();
  if (rez.zmeneno || sla.zmeneno) {
    if (rez.zmeneno) {
      zobrazToast(`Vypršela dočasná rezervace skladu u objednávky #${rez.expirovane.join(', #')}.`);
    }
    renderVse();
    return;
  }

  const state = ziskejStav();
  if (ui.aktivniRole === 'kds') {
    aktualizujKdsCasovace(state);
  } else if (ui.aktivniRole === 'pos') {
    aktualizujPosSlaCasovace(state);
  }
}, 1000);

vyhodnotExpirovaneRezervace();
vyhodnotSLACasovace();
renderVse();