/**
 * UI modul: Pohled Zákazník (QR aplikace)
 * Pokrývá: UC-01, UC-02, REQ-F-01, REQ-F-02, REQ-F-03, REQ-F-04, REQ-F-12, REQ-NF-03
 */

import { jeStulZamcenZUrl } from './auth.js';
import {
  KANALY_OBJEDNAVKY,
  KATEGORIE_PRODUKTU,
  STAVY_OBJEDNAVKY,
  SLA_LIMIT_DEMO_MS,
  ziskejSlaLimitMs,
  ziskejKatalogSDostupnosti,
  ziskejDetailObjednavky,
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

function popisSlaLimituObjednavky(obj) {
  const limitMs = obj.sla_limit_pri_zpozdeni_ms || ziskejSlaLimitMs();
  return limitMs === SLA_LIMIT_DEMO_MS ? '10 s (Demo SLA)' : '10 minut';
}

function renderKatalogSekce(nadpis, produkty, kosik) {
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
                  data-action="qr-add"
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

function renderQrKartaObjednavky(obj) {
  const detail = ziskejDetailObjednavky(obj.id_objednavky);
  if (!detail) return '';
  const { polozky, uctenka } = detail;
  const limitText = popisSlaLimituObjednavky(obj);

  return `
    <article class="card order-card ${obj.zpozdena ? 'card-delayed' : ''}">
      <div class="section-header" style="margin-bottom: 4px;">
        <div>
          <strong>Objednávka #${obj.id_objednavky}</strong> · ${esc(obj.cislo_stolu)} ·
          <strong>${formatCena(obj.celkova_cena)}</strong>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <span class="badge badge-state">${esc(obj.stav)}</span>
          ${
            obj.cesta_vyrizeni
              ? `<span class="badge badge-dmn">DMN #${obj.dmn_pravidlo_id}: ${esc(obj.cesta_vyrizeni)}</span>`
              : ''
          }
          ${obj.zpozdena ? `<span class="badge badge-danger">Zpožděno &gt; ${limitText}</span>` : ''}
        </div>
      </div>

      ${
        obj.stav === STAVY_OBJEDNAVKY.CEKA_NA_PLATBU
          ? `<div class="alert alert-info">
               Probíhá online platba (dočasná rezervace skladu aktivní).
               <div style="margin-top: 8px;">
                 <button type="button" class="btn btn-sm btn-primary" data-action="qr-resume-pay" data-order-id="${obj.id_objednavky}">
                   Pokračovat k platební bráně
                 </button>
               </div>
             </div>`
          : ''
      }

      ${
        obj.zpozdeni_notifikace_qr && obj.stav === STAVY_OBJEDNAVKY.V_PRIPRAVE
          ? `<div class="alert alert-danger">
               <strong>Omlouváme se za zdržení:</strong> Příprava vaší objednávky na baru přesáhla limit ${limitText}. Barista na ní intenzivně pracuje a obsluha vám ji ihned přinese.
             </div>`
          : ''
      }

      ${
        obj.zpozdeni_notifikace_qr && obj.stav === STAVY_OBJEDNAVKY.PRIPRAVENA_K_VYDEJI
          ? `<div class="alert alert-warn">
               <strong>Děkujeme za trpělivost:</strong> Vaše opožděná objednávka je již na baru hotová a obsluha vám ji právě nese ke stolu.
             </div>`
          : ''
      }

      ${
        obj.stav === STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA
          ? `<div class="alert alert-success">
               Objednávka byla naservírována a uzavřena.
               ${
                 obj.celkova_doba_vyrizeni_ms !== null
                   ? ` Celková doba vyřízení: <strong>${formatTrvani(obj.celkova_doba_vyrizeni_ms)}</strong>.`
                   : ''
               }
             </div>`
          : ''
      }

      ${
        obj.stav === STAVY_OBJEDNAVKY.NEZAPLACENA
          ? `<div class="alert alert-danger">
               <strong>Online platba nebyla dokončena (REQ-F-04).</strong> Sklad zůstal beze změny a účtenka nebyla vystavena.
               <div style="margin-top: 8px; display: flex; gap: 8px; flex-wrap: wrap;">
                 <button type="button" class="btn btn-sm btn-primary" data-action="qr-retry-pay" data-order-id="${obj.id_objednavky}">
                   Zkusit zaplatit znovu
                 </button>
                 <button type="button" class="btn btn-sm btn-danger" data-action="qr-cancel-order" data-order-id="${obj.id_objednavky}">
                   Zrušit objednávku
                 </button>
               </div>
             </div>`
          : ''
      }

      <ul class="order-items-list">
        ${polozky
          .map(
            (p) => `
            <li>
              <span>
                ${p.mnozstvi}× ${esc(p.nazev_produktu)}
                ${p.poznamka ? `<span class="item-note">Pozn.: ${esc(p.poznamka)}</span>` : ''}
              </span>
              <span>${formatCena(p.mnozstvi * p.jednotkova_cena)}</span>
            </li>
          `
          )
          .join('')}
      </ul>

      ${
        uctenka
          ? `<div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">
               <span class="muted">Fiskální kód: <code>${esc(uctenka.fiskalni_kod)}</code></span>
               <div style="display:flex; gap:6px; flex-wrap:wrap;">
                 <button type="button" class="btn btn-sm" data-action="view-receipt" data-order-id="${obj.id_objednavky}">
                   Zobrazit e-účtenku
                 </button>
                 <button type="button" class="btn btn-sm btn-primary" data-action="download-receipt" data-order-id="${obj.id_objednavky}">
                   Stáhnout .txt
                 </button>
               </div>
             </div>`
          : ''
      }

      <details>
        <summary class="muted" style="cursor:pointer;">Historie stavů (${obj.historie_stavu.length})</summary>
        <ul class="history-list">
          ${obj.historie_stavu
            .map(
              (h) =>
                `<li><code>${formatCas(h.cas)}</code> · <strong>${esc(h.od || '(Nová)')} → ${esc(
                  h.do
                )}</strong> — ${esc(h.duvod)}</li>`
            )
            .join('')}
        </ul>
      </details>
    </article>
  `;
}

/**
 * Vykreslí kompletní pohled Zákazníka (QR).
 */
export function renderQrPohled(state, ui) {
  const katalog = ziskejKatalogSDostupnosti(ui.qrEditovanaObjednavkaId);
  const napoje = katalog.filter((p) => p.kategorie === KATEGORIE_PRODUKTU.NAPOJ);
  const dezerty = katalog.filter((p) => p.kategorie === KATEGORIE_PRODUKTU.DEZERT);
  const mapaProduktu = new Map(katalog.map((p) => [p.id_produktu, p]));
  const celkem = spoctiCenuKosiku(ui.qrKosik, katalog);
  const stulZamcen = jeStulZamcenZUrl();

  const mojeObjednavky = state.objednavky
    .filter(
      (o) =>
        o.kanal === KANALY_OBJEDNAVKY.QR &&
        o.token_relace === ui.tokenRelace &&
        o.stav !== STAVY_OBJEDNAVKY.ROZPRACOVANA
    )
    .sort((a, b) => b.id_objednavky - a.id_objednavky);

  const stolyOptions = Array.from({ length: 10 }, (_, i) => {
    const nazev = `Stůl ${i + 1}`;
    return `<option value="${nazev}" ${ui.qrStul === nazev ? 'selected' : ''}>${nazev}</option>`;
  }).join('');

  return `
    <div class="section-header">
      <div>
        <h2>QR Objednávka u stolu</h2>
        <span class="muted">Relace: <code>${esc(ui.tokenRelace)}</code> (bez registrace – REQ-NF-03)</span>
      </div>
      <label>
        <strong>Váš stůl:</strong>
        <select id="qr-table-select" class="select" ${stulZamcen ? 'disabled' : ''}>${stolyOptions}</select>
        ${stulZamcen ? '<span class="muted" style="margin-left:4px;">(QR kód)</span>' : ''}
      </label>
    </div>

    ${
      ui.qrChyba
        ? `<div class="alert alert-danger">
             <div>${esc(ui.qrChyba)}</div>
             ${
               ui.qrChybaVyprodano
                 ? `<div style="margin-top:8px;">
                      <button type="button" class="btn btn-sm btn-danger" data-action="qr-prune-soldout">
                        Odebrat vyprodané položky z košíku
                      </button>
                    </div>`
                 : ''
             }
           </div>`
        : ''
    }

    <div class="qr-layout">
      <section class="card">
        ${renderKatalogSekce('Nápoje (příprava na baru)', napoje, ui.qrKosik)}
        ${renderKatalogSekce('Dezerty (vitrinový výdej)', dezerty, ui.qrKosik)}
      </section>

      <aside class="card">
        <h3>Košík (${esc(ui.qrStul)})</h3>
        ${
          ui.qrEditovanaObjednavkaId
            ? `<div class="alert alert-warn">
                 <div>Upravujete rozpracovanou objednávku <strong>#${ui.qrEditovanaObjednavkaId}</strong> po vyprodání položky.</div>
                 <div style="margin-top:8px;">
                   <button type="button" class="btn btn-sm btn-danger" data-action="qr-cancel-order" data-order-id="${ui.qrEditovanaObjednavkaId}">
                     Zrušit objednávku #${ui.qrEditovanaObjednavkaId}
                   </button>
                 </div>
               </div>`
            : ''
        }
        ${
          ui.qrKosik.length === 0
            ? '<p class="muted">Košík je prázdný. Vyberte položky z nabídky.</p>'
            : `
              <div>
                ${ui.qrKosik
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
                                ? `<span class="badge badge-danger" style="margin-left:6px;">Mezitím vyprodáno (dost.: ${p.dostupne_kusy} ks)</span>`
                                : ''
                            }
                          </div>
                          <span>${formatCena(p.cena * item.mnozstvi)}</span>
                        </div>
                        <div class="cart-item-row">
                          <div class="qty-controls">
                            <button type="button" class="btn btn-sm" data-action="qr-qty" data-idx="${idx}" data-delta="-1">−</button>
                            <span>${item.mnozstvi}</span>
                            <button type="button" class="btn btn-sm" data-action="qr-qty" data-idx="${idx}" data-delta="1">+</button>
                          </div>
                          <button type="button" class="btn btn-sm btn-ghost" data-action="qr-remove" data-idx="${idx}">Odebrat</button>
                        </div>
                        <input
                          type="text"
                          class="input input-full"
                          placeholder="Poznámka (např. ovesné mléko, bez ledu)"
                          value="${esc(item.poznamka)}"
                          data-note-role="qr"
                          data-idx="${idx}"
                        />
                      </div>
                    `;
                  })
                  .join('')}
              </div>
              <div class="cart-total">
                <span>Celkem k úhradě</span>
                <span>${formatCena(celkem)}</span>
              </div>
              <div style="margin-top: 12px; display: flex; gap: 8px; flex-wrap: wrap;">
                <button type="button" class="btn btn-primary" style="flex:1;" data-action="qr-review">
                  Přejít k souhrnu před platbou
                </button>
              </div>
            `
        }
      </aside>
    </div>

    ${
      mojeObjednavky.length > 0
        ? `
          <section style="margin-top: 20px;">
            <h3>Moje objednávky v této relaci</h3>
            ${mojeObjednavky.map((o) => renderQrKartaObjednavky(o)).join('')}
          </section>
        `
        : ''
    }
  `;
}