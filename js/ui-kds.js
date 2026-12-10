/**
 * UI modul: Pohled Barista (KDS – barový displej)
 * Pokrývá: UC-05, REQ-F-09, REQ-F-10, REQ-NF-04, AC-05
 */

import { DMN_CESTY } from './dmn.js';
import { jeRolePrihlasena, renderPinBrana } from './auth.js';
import {
  STAVY_OBJEDNAVKY,
  SLA_LIMIT_DEMO_MS,
  ziskejSlaLimitMs,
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

function formatTrvani(ms) {
  if (ms === null || ms === undefined) return '—';
  const celkemSek = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(celkemSek / 60);
  const sek = celkemSek % 60;
  return `${String(min).padStart(2, '0')}:${String(sek).padStart(2, '0')}`;
}

function popisLimituProObjednavku(obj) {
  const limitMs = obj.sla_limit_pri_zpozdeni_ms || ziskejSlaLimitMs();
  return limitMs === SLA_LIMIT_DEMO_MS ? '10 s (Demo)' : '10 min';
}

export function renderKdsPohled(state, ui) {
  if (!jeRolePrihlasena('kds')) {
    return renderPinBrana('kds', ui.pinChyba, ui.pinDraft);
  }

  const aktivniLimitMs = ziskejSlaLimitMs();
  const limitPopisek = aktivniLimitMs === SLA_LIMIT_DEMO_MS ? '10 s (Demo)' : '10 min';

  const frontaBaru = state.objednavky
    .filter(
      (o) =>
        o.stav === STAVY_OBJEDNAVKY.V_PRIPRAVE &&
        o.cesta_vyrizeni === DMN_CESTY.STANDARDNI_BAR
    )
    .sort((a, b) => Date.parse(a.cas_zaplaceni) - Date.parse(b.cas_zaplaceni));

  return `
    <div class="section-header">
      <div>
        <h2>Barista – Barový displej (KDS)</h2>
        <span class="muted">Pouze zaplacené objednávky směrované DMN na bar (<code>V_priprave</code>) · Aktivní SLA limit: <strong>${limitPopisek}</strong></span>
      </div>
      <button type="button" class="btn btn-sm btn-ghost" data-action="logout" data-role="kds">
        Odhlásit PIN
      </button>
    </div>

    ${
      frontaBaru.length === 0
        ? '<div class="card muted">Fronta baru je prázdná. Objednávky bez nápojů (jen dezert) Baristu obcházejí dle DMN.</div>'
        : `
          <div class="kds-grid">
            ${frontaBaru
              .map((o) => {
                const detail = ziskejDetailObjednavky(o.id_objednavky);
                if (!detail) return '';
                const uplynuloMs = vypocitejUplynulyCasSLA(o);
                const popisZpozdeni = popisLimituProObjednavku(o);
                return `
                  <article class="card order-card ${o.zpozdena ? 'card-delayed' : ''}">
                    <div class="section-header" style="margin-bottom:0;">
                      <strong>#${o.id_objednavky} · ${esc(o.cislo_stolu)}</strong>
                      <span class="badge ${o.zpozdena ? 'badge-danger' : 'badge-warn'}" data-kds-timer="${o.id_objednavky}">
                        ⏱ ${formatTrvani(uplynuloMs)} ${o.zpozdena ? `(Zpožděno > ${popisZpozdeni})` : ''}
                      </span>
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                      <span class="badge badge-state">${esc(o.stav)}</span>
                      <span class="badge badge-dmn">DMN #${o.dmn_pravidlo_id}: ${esc(o.cesta_vyrizeni)}</span>
                      <span class="badge">${esc(o.kanal)}</span>
                    </div>
                    <ul class="order-items-list">
                      ${detail.polozky
                        .map(
                          (p) => `
                          <li>
                            <span>
                              <strong>${p.mnozstvi}×</strong> ${esc(p.nazev_produktu)}
                              ${p.poznamka ? `<span class="item-note">Pozn.: ${esc(p.poznamka)}</span>` : ''}
                            </span>
                            <span class="muted">${esc(p.kategorie)}</span>
                          </li>
                        `
                        )
                        .join('')}
                    </ul>
                    <button type="button" class="btn btn-success" data-action="kds-done" data-order-id="${o.id_objednavky}">
                      Příprava hotova
                    </button>
                  </article>
                `;
              })
              .join('')}
          </div>
        `
    }
  `;
}

export function aktualizujKdsCasovace(state) {
  if (!jeRolePrihlasena('kds')) return;
  const aktivniLimitMs = ziskejSlaLimitMs();

  document.querySelectorAll('[data-kds-timer]').forEach((badge) => {
    const id = Number(badge.dataset.kdsTimer);
    const obj = state.objednavky.find((o) => o.id_objednavky === id);
    if (!obj) return;
    const ms = vypocitejUplynulyCasSLA(obj);
    const jeZpozdena = obj.zpozdena || ms >= aktivniLimitMs;
    const popisZpozdeni = popisLimituProObjednavku(obj);
    badge.textContent = `⏱ ${formatTrvani(ms)} ${jeZpozdena ? `(Zpožděno > ${popisZpozdeni})` : ''}`;
  });
}