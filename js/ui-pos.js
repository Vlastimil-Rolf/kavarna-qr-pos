/**
 * UI modul: Pohled Obsluha (POS & Výdej)
 * Pokrývá: UC-03, UC-04, REQ-F-05, REQ-F-11, REQ-F-13, REQ-NF-04
 */

import { jeRolePrihlasena, renderPinBrana } from './auth.js';
import {
  KANALY_OBJEDNAVKY,
  KATEGORIE_PRODUKTU,
  METODY_PLATBY,
  STAVY_OBJEDNAVKY,
  ziskejKatalogSDostupnosti,
  ziskejDetailObjednavky,
  vypocitejUplynulyCasSLA,
} from './store.js';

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

function formatTrvani(ms) {
  if (ms === null || ms === undefined) return '—';
  const celkemSek = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(celkemSek / 60);
  const sek = celkemSek % 60;
  return `${String(min).padStart(2, '0')}:${String(sek).padStart(2, '0')}`;
}

function spoctiCenuKosiku(kosik, katalog) {
  const mapa = new Map(katalog.map((p) => [p.id_produktu, p]));
  return kosik.reduce((sum, item) => {
    const prod = mapa.get(item.id_produktu);
    return sum + (prod ? prod.cena * item.mnozstvi : 0);
  }, 0);
}

function renderKatalogSekcePos(nadpis, produkty, kosik) {
  return `
    <h3>${esc(nadpis)}</h3>
    <div class="catalog-grid">
      ${produkty
        .map((p) => {
          const vKosiku = kosik
            .filter((k) => k.id_produktu === p.id_produktu)
            .reduce((s, k) => s + k.mnozstvi, 0);
          const vyprodano = p.vyprodano;
          const nelzePridat = vyprodano || vKosiku >= p.dostupne_kusy;
          return `
            <div class="product-card ${vyprodano ? 'sold-out' : ''}">
              <div class="product-top">
                <strong>${esc(p.nazev)}</strong>
                <span class="product-price">${formatCena(p.cena)}</span>
              </div>
              <div class="product-bottom">
                ${
                  vyprodano
                    ? '<span class="badge badge-danger">Vyprodáno (0 ks)</span>'
                    : `<span class="muted">Sklad: ${p.dostupne_kusy} ks</span>`
                }
                <button
                  type="button"
                  class="btn btn-sm ${vyprodano ? '' : 'btn-primary'}"
                  data-action="pos-add"
                  data-product-id="${p.id_produktu}"
                  ${nelzePridat ? 'disabled' : ''}
                >
                  ${vyprodano ? 'Vyprodáno' : '+ Přidat'}
                </button>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

function renderPosNovaObjednavka(state, ui) {
  const katalog = ziskejKatalogSDostupnosti(ui.posEditovanaObjednavkaId);
  const napoje = katalog.filter((p) => p.kategorie === KATEGORIE_PRODUKTU.NAPOJ);
  const dezerty = katalog.filter((p) => p.kategorie === KATEGORIE_PRODUKTU.DEZERT);
  const mapaProduktu = new Map(katalog.map((p) => [p.id_produktu, p]));
  const celkem = spoctiCenuKosiku(ui.posKosik, katalog);

  const rozpracovanePos = state.objednavky.filter(
    (o) =>
      o.kanal === KANALY_OBJEDNAVKY.PULT &&
      o.stav === STAVY_OBJEDNAVKY.ROZPRACOVANA &&
      o.id_objednavky !== ui.posEditovanaObjednavkaId
  );
  const cekajiciPos = state.objednavky.filter(
    (o) => o.kanal === KANALY_OBJEDNAVKY.PULT && o.stav === STAVY_OBJEDNAVKY.CEKA_NA_PLATBU
  );
  const nezaplacenePos = state.objednavky.filter(
    (o) => o.kanal === KANALY_OBJEDNAVKY.PULT && o.stav === STAVY_OBJEDNAVKY.NEZAPLACENA
  );

  const stoly = [
    `<option value="S sebou" ${ui.posStul === 'S sebou' ? 'selected' : ''}>S sebou</option>`,
    ...Array.from({ length: 10 }, (_, i) => {
      const nazev = `Stůl ${i + 1}`;
      return `<option value="${nazev}" ${ui.posStul === nazev ? 'selected' : ''}>${nazev}</option>`;
    }),
  ].join('');

  return `
    ${
      ui.posChyba
        ? `<div class="alert alert-danger">
             <div>${esc(ui.posChyba)}</div>
             ${
               ui.posChybaVyprodano
                 ? `<div style="margin-top:8px;">
                      <button type="button" class="btn btn-sm btn-danger" data-action="pos-prune-soldout">
                        Odebrat vyprodané položky
                      </button>
                    </div>`
                 : ''
             }
           </div>`
        : ''
    }

    ${
      rozpracovanePos.length > 0
        ? `<div class="alert alert-warn">
             <strong>Rozpracované pultové objednávky k úpravě (vráceno z re-validace skladu):</strong>
             ${rozpracovanePos
               .map(
                 (o) => `
                 <div style="margin-top:8px; display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
                   <span>Obj. #${o.id_objednavky} (${esc(o.cislo_stolu)}, ${formatCena(o.celkova_cena)})</span>
                   <span class="badge badge-state">${esc(o.stav)}</span>
                   <button type="button" class="btn btn-sm btn-primary" data-action="pos-edit-draft" data-order-id="${o.id_objednavky}">
                     Načíst k úpravě
                   </button>
                   <button type="button" class="btn btn-sm btn-danger" data-action="pos-cancel-order" data-order-id="${o.id_objednavky}">
                     Stornovat
                   </button>
                 </div>
               `
               )
               .join('')}
           </div>`
        : ''
    }

    ${
      cekajiciPos.length > 0
        ? `<div class="alert alert-info">
             <strong>Rozběhnuté platby na POS terminálu (rezervace aktivní):</strong>
             ${cekajiciPos
               .map(
                 (o) => `
                 <div style="margin-top:8px; display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
                   <span>Obj. #${o.id_objednavky} (${esc(o.cislo_stolu)}, ${formatCena(o.celkova_cena)})</span>
                   <button type="button" class="btn btn-sm btn-primary" data-action="pos-resume-terminal" data-order-id="${o.id_objednavky}">
                     Otevřít terminál
                   </button>
                 </div>
               `
               )
               .join('')}
           </div>`
        : ''
    }

    ${
      nezaplacenePos.length > 0
        ? `<div class="alert alert-warn">
             <strong>Chyba platebního terminálu – čeká na vyřešení (UC-03 alt. 3a / REQ-F-13):</strong>
             ${nezaplacenePos
               .map(
                 (o) => `
                 <div style="margin-top:8px; display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
                   <span>Obj. #${o.id_objednavky} (${esc(o.cislo_stolu)}, ${formatCena(o.celkova_cena)})</span>
                   <span class="badge badge-state">${esc(o.stav)}</span>
                   <button type="button" class="btn btn-sm btn-success" data-action="pos-switch-cash" data-order-id="${o.id_objednavky}">
                     Přepnout na Hotovost a dokončit
                   </button>
                   <button type="button" class="btn btn-sm btn-primary" data-action="pos-retry-terminal" data-order-id="${o.id_objednavky}">
                     Opakovat terminál
                   </button>
                   <button type="button" class="btn btn-sm btn-danger" data-action="pos-cancel-order" data-order-id="${o.id_objednavky}">
                     Stornovat
                   </button>
                 </div>
               `
               )
               .join('')}
           </div>`
        : ''
    }

    <div class="qr-layout">
      <section class="card">
        ${renderKatalogSekcePos('Nápoje', napoje, ui.posKosik)}
        ${renderKatalogSekcePos('Dezerty', dezerty, ui.posKosik)}
      </section>

      <aside class="card">
        <h3>Pultový účet</h3>
        ${
          ui.posEditovanaObjednavkaId
            ? `<div class="alert alert-warn">
                 <div>Upravujete rozpracovanou objednávku <strong>#${ui.posEditovanaObjednavkaId}</strong> po selhání re-validace skladu.</div>
                 <div style="margin-top:8px;">
                   <button type="button" class="btn btn-sm btn-danger" data-action="pos-cancel-order" data-order-id="${ui.posEditovanaObjednavkaId}">
                     Stornovat objednávku #${ui.posEditovanaObjednavkaId}
                   </button>
                 </div>
               </div>`
            : ''
        }
        <div style="display:grid; gap:8px; margin-bottom:10px;">
          <label>
            <span class="muted">Místo / Stůl</span>
            <select id="pos-table-select" class="select input-full">${stoly}</select>
          </label>
          <label>
            <span class="muted">Způsob platby</span>
            <select id="pos-method-select" class="select input-full">
              <option value="${METODY_PLATBY.TERMINAL_POS}" ${
                ui.posMetoda === METODY_PLATBY.TERMINAL_POS ? 'selected' : ''
              }>Platební terminál (karta)</option>
              <option value="${METODY_PLATBY.HOTOVOST}" ${
                ui.posMetoda === METODY_PLATBY.HOTOVOST ? 'selected' : ''
              }>Hotovost</option>
            </select>
          </label>
        </div>

        ${
          ui.posKosik.length === 0
            ? '<p class="muted">Zatím nebyly vybrány žádné položky.</p>'
            : `
              <div>
                ${ui.posKosik
                  .map((item, idx) => {
                    const p = mapaProduktu.get(item.id_produktu);
                    if (!p) return '';
                    const nedostatek = item.mnozstvi > p.dostupne_kusy;
                    return `
                      <div class="cart-item">
                        <div class="cart-item-row">
                          <div>
                            <strong>${esc(p.nazev)}</strong>
                            ${
                              nedostatek
                                ? `<span class="badge badge-danger" style="margin-left:6px;">Vyprodáno (dost.: ${p.dostupne_kusy} ks)</span>`
                                : ''
                            }
                          </div>
                          <span>${formatCena(p.cena * item.mnozstvi)}</span>
                        </div>
                        <div class="cart-item-row">
                          <div class="qty-controls">
                            <button type="button" class="btn btn-sm" data-action="pos-qty" data-idx="${idx}" data-delta="-1">−</button>
                            <span>${item.mnozstvi}</span>
                            <button type="button" class="btn btn-sm" data-action="pos-qty" data-idx="${idx}" data-delta="1">+</button>
                          </div>
                          <button type="button" class="btn btn-sm btn-ghost" data-action="pos-remove" data-idx="${idx}">Odebrat</button>
                        </div>
                        <input
                          type="text"
                          class="input input-full"
                          placeholder="Poznámka k přípravě"
                          value="${esc(item.poznamka)}"
                          data-note-role="pos"
                          data-idx="${idx}"
                        />
                      </div>
                    `;
                  })
                  .join('')}
              </div>
              <div class="cart-total">
                <span>Celkem</span>
                <span>${formatCena(celkem)}</span>
              </div>
              <div style="margin-top:12px;">
                <button type="button" class="btn btn-primary" style="width:100%;" data-action="pos-submit">
                  ${
                    ui.posMetoda === METODY_PLATBY.HOTOVOST
                      ? 'Přijmout hotovost a zaevidovat'
                      : 'Odeslat na platební terminál'
                  }
                </button>
              </div>
            `
        }
      </aside>
    </div>
  `;
}

function renderPosFrontaVydeje(state) {
  // Oddělené rozlišení všech tří výdejních stavů dle UC-04 kroku 1 a AC-07
  const okamzityPult = state.objednavky.filter(
    (o) => o.stav === STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI
  );
  const expresniQr = state.objednavky.filter(
    (o) => o.stav === STAVY_OBJEDNAVKY.K_EXPRESNIMU_VYDEJI
  );
  const zBaru = state.objednavky.filter(
    (o) => o.stav === STAVY_OBJEDNAVKY.PRIPRAVENA_K_VYDEJI
  );

  const renderKartaVydeje = (o) => {
    const detail = ziskejDetailObjednavky(o.id_objednavky);
    if (!detail) return '';
    const jeOkamzityPult = o.stav === STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI;
    return `
      <article class="card order-card ${o.zpozdena ? 'card-delayed' : ''}">
        <div class="section-header" style="margin-bottom:0;">
          <strong>#${o.id_objednavky} · ${esc(o.cislo_stolu)}</strong>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <span class="badge badge-state">${esc(o.stav)}</span>
            <span class="badge badge-dmn">DMN #${o.dmn_pravidlo_id}: ${esc(o.cesta_vyrizeni)}</span>
            ${o.zpozdena ? '<span class="badge badge-danger">Zpožděno (SLA)</span>' : ''}
          </div>
        </div>
        <div class="muted">
          Kanál: ${esc(o.kanal)} · Zaplaceno: ${formatCas(o.cas_zaplaceni)}
          ${o.doba_pripravy_ms !== null ? ` · Příprava: ${formatTrvani(o.doba_pripravy_ms)}` : ''}
        </div>
        <ul class="order-items-list">
          ${detail.polozky
            .map(
              (p) => `
              <li>
                <span>${p.mnozstvi}× ${esc(p.nazev_produktu)} ${
                  p.poznamka ? `<span class="item-note">Pozn.: ${esc(p.poznamka)}</span>` : ''
                }</span>
                <span>${formatCena(p.mnozstvi * p.jednotkova_cena)}</span>
              </li>
            `
            )
            .join('')}
        </ul>
        <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-sm" data-action="view-receipt" data-order-id="${o.id_objednavky}">
            Účtenka
          </button>
          <button type="button" class="btn btn-success" data-action="pos-close-order" data-order-id="${o.id_objednavky}">
            ${jeOkamzityPult ? 'Vydáno u pultu a uzavřít' : 'Naservírováno a uzavřít'}
          </button>
        </div>
      </article>
    `;
  };

  return `
    <div class="split-3">
      <section>
        <h3>Okamžitý výdej u pultu (DMN #2) (${okamzityPult.length})</h3>
        <p class="muted">Pultové dezerty k okamžitému předání u pultu (<code>K_okamzitemu_vydeji</code>).</p>
        ${
          okamzityPult.length === 0
            ? '<div class="card muted">Žádné pultové dezerty k okamžitému výdeji.</div>'
            : okamzityPult.map(renderKartaVydeje).join('')
        }
      </section>

      <section>
        <h3>Expresní výdej ke stolu – QR (DMN #1) (${expresniQr.length})</h3>
        <p class="muted">Zaplacené QR dezerty z vitríny k donesení ke stolu (<code>K_expresnimu_vydeji</code>).</p>
        ${
          expresniQr.length === 0
            ? '<div class="card muted">Žádné QR objednávky ve frontě expresního výdeje.</div>'
            : expresniQr.map(renderKartaVydeje).join('')
        }
      </section>

      <section>
        <h3>Připraveno z baru (od Baristy) (${zBaru.length})</h3>
        <p class="muted">Objednávky s nápoji potvrzené Baristou na KDS (<code>Pripravena_k_vydeji</code>).</p>
        ${
          zBaru.length === 0
            ? '<div class="card muted">Žádné objednávky připravené z baru.</div>'
            : zBaru.map(renderKartaVydeje).join('')
        }
      </section>
    </div>
  `;
}

function renderPosArchivASklad(state) {
  const katalog = ziskejKatalogSDostupnosti();
  const uzavrene = state.objednavky
    .filter(
      (o) =>
        o.stav === STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA ||
        o.stav === STAVY_OBJEDNAVKY.NEDOKONCENA
    )
    .sort((a, b) => b.id_objednavky - a.id_objednavky);

  return `
    <div class="split-2">
      <section class="card">
        <h3>Archiv objednávek (${uzavrene.length})</h3>
        ${
          uzavrene.length === 0
            ? '<p class="muted">Zatím nejsou žádné uzavřené ani stornované objednávky.</p>'
            : `
              <div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Kanál / Stůl</th>
                      <th>Stav &amp; DMN</th>
                      <th>Cena</th>
                      <th>Doba vyřízení</th>
                      <th>Doklad</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${uzavrene
                      .map((o) => {
                        const uctenka = state.uctenky.find((u) => u.id_objednavky === o.id_objednavky);
                        return `
                          <tr>
                            <td>#${o.id_objednavky}</td>
                            <td>${esc(o.kanal)} · ${esc(o.cislo_stolu)}</td>
                            <td>
                              <span class="badge badge-state">${esc(o.stav)}</span>
                              ${o.zpozdena ? '<span class="badge badge-danger">SLA</span>' : ''}
                              ${
                                o.cesta_vyrizeni
                                  ? `<div class="muted">${esc(o.cesta_vyrizeni)}</div>`
                                  : ''
                              }
                            </td>
                            <td>${formatCena(o.celkova_cena)}</td>
                            <td>
                              ${formatTrvani(o.celkova_doba_vyrizeni_ms)}
                              ${
                                o.doba_pripravy_ms !== null
                                  ? `<div class="muted">Bar: ${formatTrvani(o.doba_pripravy_ms)}</div>`
                                  : ''
                              }
                            </td>
                            <td>
                              ${
                                uctenka
                                  ? `<button type="button" class="btn btn-sm" data-action="view-receipt" data-order-id="${o.id_objednavky}">Zobrazit</button>`
                                  : '—'
                              }
                            </td>
                          </tr>
                        `;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
        }
      </section>

      <section class="card">
        <h3>Celkový stav skladu (testovací doplnění)</h3>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Produkt</th>
                <th>Kategorie</th>
                <th>Sklad / Dost.</th>
                <th>Doplnit</th>
              </tr>
            </thead>
            <tbody>
              ${katalog
                .map(
                  (p) => `
                  <tr>
                    <td><strong>${esc(p.nazev)}</strong></td>
                    <td>${esc(p.kategorie)}</td>
                    <td>
                      ${p.skladova_zasoba} ks
                      ${
                        p.dostupne_kusy !== p.skladova_zasoba
                          ? `<span class="muted">(volné: ${p.dostupne_kusy})</span>`
                          : ''
                      }
                    </td>
                    <td>
                      <button type="button" class="btn btn-sm" data-action="pos-restock" data-product-id="${p.id_produktu}" data-qty="1">+1</button>
                      <button type="button" class="btn btn-sm" data-action="pos-restock" data-product-id="${p.id_produktu}" data-qty="5">+5</button>
                    </td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

export function renderPosPohled(state, ui) {
  if (!jeRolePrihlasena('pos')) {
    return renderPinBrana('pos', ui.pinChyba, ui.pinDraft);
  }

  const zpozdeneVPrubehu = state.objednavky.filter(
    (o) => o.stav === STAVY_OBJEDNAVKY.V_PRIPRAVE && o.zpozdena
  );
  const cekajiciVydejPocet = state.objednavky.filter((o) =>
    [
      STAVY_OBJEDNAVKY.K_EXPRESNIMU_VYDEJI,
      STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI,
      STAVY_OBJEDNAVKY.PRIPRAVENA_K_VYDEJI,
    ].includes(o.stav)
  ).length;

  return `
    <div class="section-header">
      <div>
        <h2>Obsluha – POS &amp; Výdej</h2>
        <span class="muted">UC-03 (Pultová objednávka) · UC-04 (Výdej a uzavření)</span>
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-action="logout" data-role="pos">
        Odhlásit PIN
      </button>
    </div>

    ${
      zpozdeneVPrubehu.length > 0
        ? `<div class="alert alert-danger">
             <strong>Upozornění SLA (překročen limit přípravy na baru):</strong>
             ${zpozdeneVPrubehu
               .map(
                 (o) =>
                   `#${o.id_objednavky} (${esc(o.cislo_stolu)}, ${o.kanal}, čas: <span data-pos-sla-timer="${o.id_objednavky}">${formatTrvani(
                     vypocitejUplynulyCasSLA(o)
                   )}</span>)`
               )
               .join(' · ')}
           </div>`
        : ''
    }

    <div class="pos-tabs">
      <button type="button" class="pos-tab ${ui.posZalozka === 'nova' ? 'active' : ''}" data-action="pos-tab" data-tab="nova">
        Sekce A: Nová pultová objednávka
      </button>
      <button type="button" class="pos-tab ${ui.posZalozka === 'vydej' ? 'active' : ''}" data-action="pos-tab" data-tab="vydej">
        Sekce B: Fronta k výdeji (${cekajiciVydejPocet})
      </button>
      <button type="button" class="pos-tab ${ui.posZalozka === 'archiv' ? 'active' : ''}" data-action="pos-tab" data-tab="archiv">
        Sekce C: Archiv &amp; Sklad
      </button>
    </div>

    ${
      ui.posZalozka === 'nova'
        ? renderPosNovaObjednavka(state, ui)
        : ui.posZalozka === 'vydej'
        ? renderPosFrontaVydeje(state)
        : renderPosArchivASklad(state)
    }
  `;
}

export function aktualizujPosSlaCasovace(state) {
  if (!jeRolePrihlasena('pos')) return;
  document.querySelectorAll('[data-pos-sla-timer]').forEach((span) => {
    const id = Number(span.dataset.posSlaTimer);
    const obj = state.objednavky.find((o) => o.id_objednavky === id);
    if (!obj) return;
    span.textContent = formatTrvani(vypocitejUplynulyCasSLA(obj));
  });
}