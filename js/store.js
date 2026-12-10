/**
 * Centrální úložiště a doménová logika: Integrovaný kavárenský systém (QR + POS)
 * Zdroj: OMO1 Ú5 (kap. 3, 5, 6.1, 6.2, 7, 8) + Technické zadání prototypu Ú6
 */

import { vyhodnotDMN, odvodObsahujeNapoj, mapujDMNNaStav } from './dmn.js';

export const STORAGE_KEY = 'iks_qr_pos_state_v1';
export const SYNC_CHANNEL_NAME = 'iks_qr_pos_sync_v1';
export const SLA_LIMIT_REALNY_MS = 10 * 60 * 1000;
export const SLA_LIMIT_DEMO_MS = 10 * 1000;
export const SLA_LIMIT_MS = SLA_LIMIT_REALNY_MS;
export const REZERVACE_TTL_MS = 5 * 60 * 1000;

export const KANALY_OBJEDNAVKY = Object.freeze({
  QR: 'QR',
  PULT: 'Pult',
});

export const KATEGORIE_PRODUKTU = Object.freeze({
  NAPOJ: 'Napoj',
  DEZERT: 'Dezert',
});

export const METODY_PLATBY = Object.freeze({
  ONLINE_KARTA: 'Online_karta',
  APPLE_GOOGLE_PAY: 'Apple_Google_Pay',
  TERMINAL_POS: 'Terminal_POS',
  HOTOVOST: 'Hotovost',
});

export const STAVY_PLATBY = Object.freeze({
  AUTORIZOVANA: 'Autorizovana',
  ZAMITNUTA: 'Zamitnuta',
});

export const FORMY_UCTENKY = Object.freeze({
  ELEKTRONICKA_QR: 'Elektronicka_QR',
  TISTENA_POS: 'Tistena_POS',
});

/**
 * Kompletní množina stavů entity Objednávka (Ú5 kap. 6.1).
 */
export const STAVY_OBJEDNAVKY = Object.freeze({
  ROZPRACOVANA: 'Rozpracovana',
  CEKA_NA_PLATBU: 'Ceka_na_platbu',
  NEZAPLACENA: 'Nezaplacena',
  NEDOKONCENA: 'Nedokoncena',
  ZAPLACENA_PRIJATA: 'Zaplacena_Prijata',
  V_PRIPRAVE: 'V_priprave',
  K_EXPRESNIMU_VYDEJI: 'K_expresnimu_vydeji',
  K_OKAMZITEMU_VYDEJI: 'K_okamzitemu_vydeji',
  PRIPRAVENA_K_VYDEJI: 'Pripravena_k_vydeji',
  UZAVRENA_ARCHIVOVANA: 'Uzavrena_Archivovana',
});

/**
 * Explicitní tabulka povolených přechodů stavového automatu Objednávky (Ú5 kap. 6.2).
 */
export const POVOLENE_PRECHODY = Object.freeze({
  [STAVY_OBJEDNAVKY.ROZPRACOVANA]: Object.freeze([
    STAVY_OBJEDNAVKY.NEDOKONCENA,
    STAVY_OBJEDNAVKY.CEKA_NA_PLATBU,
    STAVY_OBJEDNAVKY.ZAPLACENA_PRIJATA,
  ]),
  [STAVY_OBJEDNAVKY.CEKA_NA_PLATBU]: Object.freeze([
    STAVY_OBJEDNAVKY.ZAPLACENA_PRIJATA,
    STAVY_OBJEDNAVKY.NEZAPLACENA,
  ]),
  [STAVY_OBJEDNAVKY.NEZAPLACENA]: Object.freeze([
    STAVY_OBJEDNAVKY.CEKA_NA_PLATBU,
    STAVY_OBJEDNAVKY.ROZPRACOVANA,
    STAVY_OBJEDNAVKY.ZAPLACENA_PRIJATA,
    STAVY_OBJEDNAVKY.NEDOKONCENA,
  ]),
  [STAVY_OBJEDNAVKY.NEDOKONCENA]: Object.freeze([]),
  [STAVY_OBJEDNAVKY.ZAPLACENA_PRIJATA]: Object.freeze([
    STAVY_OBJEDNAVKY.V_PRIPRAVE,
    STAVY_OBJEDNAVKY.K_EXPRESNIMU_VYDEJI,
    STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI,
  ]),
  [STAVY_OBJEDNAVKY.V_PRIPRAVE]: Object.freeze([
    STAVY_OBJEDNAVKY.V_PRIPRAVE,
    STAVY_OBJEDNAVKY.PRIPRAVENA_K_VYDEJI,
  ]),
  [STAVY_OBJEDNAVKY.K_EXPRESNIMU_VYDEJI]: Object.freeze([
    STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA,
  ]),
  [STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI]: Object.freeze([
    STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA,
  ]),
  [STAVY_OBJEDNAVKY.PRIPRAVENA_K_VYDEJI]: Object.freeze([
    STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA,
  ]),
  [STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA]: Object.freeze([]),
});

/**
 * Výchozí katalog (4 nápoje + 4 dezerty):
 * - id 7 (Pistáciový croissant): sklad = 1 ks pro test AC-02 / Výjimky B
 * - id 8 (Tiramisu klasik): sklad = 0 ks pro test REQ-F-01 („Vyprodáno“ a blokace)
 */
export function vytvorVychoziKatalog() {
  return [
    {
      id_produktu: 1,
      nazev: 'Espresso',
      kategorie: KATEGORIE_PRODUKTU.NAPOJ,
      cena: 59,
      skladova_zasoba: 20,
      aktivni: true,
    },
    {
      id_produktu: 2,
      nazev: 'Cappuccino',
      kategorie: KATEGORIE_PRODUKTU.NAPOJ,
      cena: 79,
      skladova_zasoba: 15,
      aktivni: true,
    },
    {
      id_produktu: 3,
      nazev: 'Flat White',
      kategorie: KATEGORIE_PRODUKTU.NAPOJ,
      cena: 85,
      skladova_zasoba: 12,
      aktivni: true,
    },
    {
      id_produktu: 4,
      nazev: 'Domácí malinová limonáda',
      kategorie: KATEGORIE_PRODUKTU.NAPOJ,
      cena: 75,
      skladova_zasoba: 8,
      aktivni: true,
    },
    {
      id_produktu: 5,
      nazev: 'Cheesecake malina',
      kategorie: KATEGORIE_PRODUKTU.DEZERT,
      cena: 95,
      skladova_zasoba: 6,
      aktivni: true,
    },
    {
      id_produktu: 6,
      nazev: 'Čokoládový brownie',
      kategorie: KATEGORIE_PRODUKTU.DEZERT,
      cena: 89,
      skladova_zasoba: 5,
      aktivni: true,
    },
    {
      id_produktu: 7,
      nazev: 'Pistáciový croissant',
      kategorie: KATEGORIE_PRODUKTU.DEZERT,
      cena: 85,
      skladova_zasoba: 1,
      aktivni: true,
    },
    {
      id_produktu: 8,
      nazev: 'Tiramisu klasik',
      kategorie: KATEGORIE_PRODUKTU.DEZERT,
      cena: 105,
      skladova_zasoba: 0,
      aktivni: true,
    },
  ];
}

function klonuj(obj) {
  if (typeof structuredClone === 'function') {
    return structuredClone(obj);
  }
  return JSON.parse(JSON.stringify(obj));
}

function tedIso() {
  return new Date().toISOString();
}

function zaokrouhliCenu(hodnota) {
  return Math.round(hodnota * 100) / 100;
}

function vypocitejKratkyHash(vstup) {
  let hash = 2166136261;
  for (let i = 0; i < vstup.length; i += 1) {
    hash ^= vstup.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
}

export function vygenerujFiskalniKod(idObjednavky, datumIso) {
  const datumCast = datumIso.slice(0, 10).replace(/-/g, '');
  const podpis = vypocitejKratkyHash(`${idObjednavky}|${datumIso}`);
  return `FIK-${datumCast}-${idObjednavky}-${podpis}`;
}

function vygenerujIdTransakce(idObjednavky, metoda, casIso) {
  const prefix = metoda === METODY_PLATBY.TERMINAL_POS ? 'POS' : 'GW';
  const hash = vypocitejKratkyHash(`${prefix}|${idObjednavky}|${casIso}`);
  return `${prefix}-${idObjednavky}-${hash}`;
}

function vytvorVychoziStav(zachovatSlaLimitMs = SLA_LIMIT_REALNY_MS) {
  return {
    verze: 1,
    revize: 1,
    posledniZmena: tedIso(),
    nastaveni: {
      sla_limit_ms:
        zachovatSlaLimitMs === SLA_LIMIT_DEMO_MS
          ? SLA_LIMIT_DEMO_MS
          : SLA_LIMIT_REALNY_MS,
    },
    sekvence: {
      objednavka: 1001,
      polozka: 1,
      platba: 1,
      uctenka: 1,
    },
    produkty: vytvorVychoziKatalog(),
    objednavky: [],
    polozky_objednavky: [],
    platby: [],
    uctenky: [],
    rezervace: {},
  };
}

// --- Správa odběratelů a cross-tab synchronizace ---

const odberatele = new Set();
let posledniOznamenaZnacka = null;
let broadcastKanal = null;
let syncInicializovana = false;

function vytvorZnackuStavu(state) {
  return `${state.posledniZmena}:${state.revize}`;
}

function oznamOdberatele(state, zdroj) {
  const znacka = vytvorZnackuStavu(state);
  if (zdroj !== 'local' && znacka === posledniOznamenaZnacka) {
    return;
  }
  posledniOznamenaZnacka = znacka;
  const snapshot = klonuj(state);
  for (const listener of odberatele) {
    try {
      listener(snapshot, { zdroj });
    } catch (err) {
      console.error('Chyba v odběrateli změn store:', err);
    }
  }
}

function inicializujSynchronizaci() {
  if (syncInicializovana || typeof window === 'undefined') {
    return;
  }
  syncInicializovana = true;

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) {
      return;
    }
    const cerstvyStav = nactiStavInterni();
    oznamOdberatele(cerstvyStav, 'storage');
  });

  if (typeof BroadcastChannel !== 'undefined') {
    broadcastKanal = new BroadcastChannel(SYNC_CHANNEL_NAME);
    broadcastKanal.addEventListener('message', (event) => {
      if (event.data?.typ !== 'STATE_UPDATED') {
        return;
      }
      const cerstvyStav = nactiStavInterni();
      oznamOdberatele(cerstvyStav, 'broadcast');
    });
  }
}

function nactiStavInterni() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const vychozi = vytvorVychoziStav();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(vychozi));
      return vychozi;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.verze !== 1 || !Array.isArray(parsed.produkty)) {
      const vychozi = vytvorVychoziStav();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(vychozi));
      return vychozi;
    }
    if (!parsed.rezervace || typeof parsed.rezervace !== 'object') {
      parsed.rezervace = {};
    }
    if (!parsed.nastaveni || typeof parsed.nastaveni.sla_limit_ms !== 'number') {
      parsed.nastaveni = { sla_limit_ms: SLA_LIMIT_REALNY_MS };
    }
    return parsed;
  } catch (err) {
    console.warn('Obnova poškozeného stavu v localStorage na výchozí demo data:', err);
    const vychozi = vytvorVychoziStav();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(vychozi));
    return vychozi;
  }
}

function ulozStavInterni(state) {
  state.revize = (state.revize || 0) + 1;
  state.posledniZmena = tedIso();
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

  if (broadcastKanal) {
    broadcastKanal.postMessage({
      typ: 'STATE_UPDATED',
      revize: state.revize,
      posledniZmena: state.posledniZmena,
    });
  }

  oznamOdberatele(state, 'local');
  return state;
}

// --- Stavový automat a skladové invarianty ---

export function jePrechodPovolen(aktualniStav, novyStav) {
  const povolene = POVOLENE_PRECHODY[aktualniStav];
  return Array.isArray(povolene) && povolene.includes(novyStav);
}

function prevedStavObjednavky(objednavka, novyStav, duvod, casIso = tedIso()) {
  if (!jePrechodPovolen(objednavka.stav, novyStav)) {
    throw new Error(
      `Neplatný přechod stavu objednávky #${objednavka.id_objednavky}: "${objednavka.stav}" -> "${novyStav}".`
    );
  }

  const puvodniStav = objednavka.stav;
  objednavka.stav = novyStav;
  objednavka.historie_stavu.push({
    od: puvodniStav,
    do: novyStav,
    cas: casIso,
    duvod,
  });
}

function jeRezervaceExpirovana(rezervace, tedMs = Date.now()) {
  if (!rezervace?.vytvoreno) return true;
  const startMs = Date.parse(rezervace.vytvoreno);
  if (Number.isNaN(startMs)) return true;
  return tedMs - startMs >= REZERVACE_TTL_MS;
}

/**
 * Uvolní všechny expirované dočasné rezervace v předaném stavu a převede dotčené objednávky
 * ze stavu Ceka_na_platbu do Nezaplacena (timeout platby dle Ú4 kap. 3 a Ú5 kap. 6.2).
 */
function uklidExpirovaneRezervaceInterni(state, tedMs = Date.now()) {
  const cas = new Date(tedMs).toISOString();
  const expirovaneIds = [];

  for (const [rezObjId, rezervace] of Object.entries(state.rezervace)) {
    if (!jeRezervaceExpirovana(rezervace, tedMs)) {
      continue;
    }
    delete state.rezervace[rezObjId];
    const idNum = Number(rezObjId);
    const obj = state.objednavky.find((o) => o.id_objednavky === idNum);
    if (obj && obj.stav === STAVY_OBJEDNAVKY.CEKA_NA_PLATBU) {
      prevedStavObjednavky(
        obj,
        STAVY_OBJEDNAVKY.NEZAPLACENA,
        'Vypršel časový limit dočasné rezervace skladu (5 min timeout platby)',
        cas
      );
    }
    expirovaneIds.push(idNum);
  }

  return expirovaneIds;
}

function vypocitejEfektivniDostupnost(state, idProduktu, ignorujObjednavkuId = null, tedMs = Date.now()) {
  const produkt = state.produkty.find((p) => p.id_produktu === idProduktu);
  if (!produkt || !produkt.aktivni) {
    return 0;
  }

  let rezervovanoJinde = 0;
  for (const [rezObjId, rezervace] of Object.entries(state.rezervace)) {
    if (ignorujObjednavkuId !== null && Number(rezObjId) === Number(ignorujObjednavkuId)) {
      continue;
    }
    if (jeRezervaceExpirovana(rezervace, tedMs)) {
      continue;
    }
    for (const pol of rezervace.polozky || []) {
      if (pol.id_produktu === idProduktu) {
        rezervovanoJinde += pol.mnozstvi;
      }
    }
  }

  return Math.max(0, produkt.skladova_zasoba - rezervovanoJinde);
}

function overDostupnostPolozek(state, polozky, ignorujObjednavkuId = null) {
  const pozadavky = new Map();
  for (const p of polozky) {
    if (!Number.isInteger(p.mnozstvi) || p.mnozstvi <= 0) {
      throw new Error(`Neplatné množství (${p.mnozstvi}) pro produkt #${p.id_produktu}.`);
    }
    pozadavky.set(p.id_produktu, (pozadavky.get(p.id_produktu) || 0) + p.mnozstvi);
  }

  const nedostupne = [];
  for (const [idProduktu, pozadovano] of pozadavky.entries()) {
    const produkt = state.produkty.find((item) => item.id_produktu === idProduktu);
    const dostupne = vypocitejEfektivniDostupnost(state, idProduktu, ignorujObjednavkuId);
    const fyzickySklad = produkt ? produkt.skladova_zasoba : 0;

    if (!produkt || !produkt.aktivni || dostupne < pozadovano || fyzickySklad < pozadovano) {
      nedostupne.push({
        id_produktu: idProduktu,
        nazev: produkt ? produkt.nazev : `Produkt #${idProduktu}`,
        pozadovano,
        dostupne,
      });
    }
  }

  return {
    ok: nedostupne.length === 0,
    nedostupne,
    agregovanePozadavky: pozadavky,
  };
}

function uvolniRezervaci(state, idObjednavky) {
  delete state.rezervace[String(idObjednavky)];
}

function zapisRezervaci(state, idObjednavky, agregovanePozadavky, casIso) {
  state.rezervace[String(idObjednavky)] = {
    id_objednavky: idObjednavky,
    vytvoreno: casIso,
    polozky: Array.from(agregovanePozadavky.entries()).map(([id_produktu, mnozstvi]) => ({
      id_produktu,
      mnozstvi,
    })),
  };
}

function overKompatibilituMetodyAKanalu(kanal, metoda) {
  const qrMetody = new Set([METODY_PLATBY.ONLINE_KARTA, METODY_PLATBY.APPLE_GOOGLE_PAY]);
  const pultMetody = new Set([METODY_PLATBY.TERMINAL_POS, METODY_PLATBY.HOTOVOST]);

  if (kanal === KANALY_OBJEDNAVKY.QR && !qrMetody.has(metoda)) {
    throw new Error(`Platební metoda "${metoda}" není povolena pro kanál QR.`);
  }
  if (kanal === KANALY_OBJEDNAVKY.PULT && !pultMetody.has(metoda)) {
    throw new Error(`Platební metoda "${metoda}" není povolena pro kanál Pult.`);
  }
}

function oznacZpozdeniObjednavky(objednavka, aktivniLimitMs, casIso) {
  const popisLimitu = aktivniLimitMs === SLA_LIMIT_DEMO_MS ? '10 s (Demo)' : '10 min';
  objednavka.zpozdena = true;
  objednavka.sla_limit_pri_zpozdeni_ms = aktivniLimitMs;
  objednavka.zpozdeni_notifikace_qr = objednavka.kanal === KANALY_OBJEDNAVKY.QR;
  prevedStavObjednavky(
    objednavka,
    STAVY_OBJEDNAVKY.V_PRIPRAVE,
    objednavka.zpozdeni_notifikace_qr
      ? `Překročen SLA limit ${popisLimitu} (alert KDS + POS + QR omluvná notifikace)`
      : `Překročen SLA limit ${popisLimitu} (alert KDS + POS, bez QR notifikace pro Pult)`,
    casIso
  );
}

// --- Veřejné API modulu store.js ---

export function ziskejStav() {
  inicializujSynchronizaci();
  return klonuj(nactiStavInterni());
}

export function ziskejSlaLimitMs() {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  return state.nastaveni?.sla_limit_ms || SLA_LIMIT_REALNY_MS;
}

export function nastavSlaLimitMs(novyLimitMs) {
  inicializujSynchronizaci();
  if (novyLimitMs !== SLA_LIMIT_REALNY_MS && novyLimitMs !== SLA_LIMIT_DEMO_MS) {
    throw new Error(`Neplatný limit SLA: ${novyLimitMs} ms.`);
  }
  const state = nactiStavInterni();
  state.nastaveni.sla_limit_ms = novyLimitMs;
  ulozStavInterni(state);
  vyhodnotSLACasovace();
  return novyLimitMs;
}

export function ziskejKatalogSDostupnosti(ignorujObjednavkuId = null) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  return state.produkty.map((produkt) => {
    const dostupne_kusy = vypocitejEfektivniDostupnost(
      state,
      produkt.id_produktu,
      ignorujObjednavkuId
    );
    return {
      ...klonuj(produkt),
      dostupne_kusy,
      vyprodano: !produkt.aktivni || dostupne_kusy <= 0,
    };
  });
}

export function ziskejDetailObjednavky(idObjednavky) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  const objednavka = state.objednavky.find((o) => o.id_objednavky === idObjednavky);
  if (!objednavka) {
    return null;
  }

  const mapaProduktu = new Map(state.produkty.map((p) => [p.id_produktu, p]));
  const polozky = state.polozky_objednavky
    .filter((p) => p.id_objednavky === idObjednavky)
    .map((p) => ({
      ...p,
      nazev_produktu: mapaProduktu.get(p.id_produktu)?.nazev ?? `Produkt #${p.id_produktu}`,
      kategorie: mapaProduktu.get(p.id_produktu)?.kategorie ?? null,
    }));

  const platby = state.platby.filter((p) => p.id_objednavky === idObjednavky);
  const uctenka = state.uctenky.find((u) => u.id_objednavky === idObjednavky) ?? null;

  return klonuj({ objednavka, polozky, platby, uctenka });
}

export function prihlasOdberZmen(listener) {
  inicializujSynchronizaci();
  odberatele.add(listener);
  return () => {
    odberatele.delete(listener);
  };
}

export function resetujDemoData() {
  inicializujSynchronizaci();
  const aktualniSla = nactiStavInterni().nastaveni?.sla_limit_ms || SLA_LIMIT_REALNY_MS;
  const vychozi = vytvorVychoziStav(aktualniSla);
  ulozStavInterni(vychozi);
  return klonuj(vychozi);
}

export function doplnSkladProduktu(idProduktu, pridatKusu) {
  inicializujSynchronizaci();
  if (!Number.isInteger(pridatKusu) || pridatKusu <= 0) {
    throw new Error('Počet doplňovaných kusů musí být kladné celé číslo.');
  }
  const state = nactiStavInterni();
  const produkt = state.produkty.find((p) => p.id_produktu === idProduktu);
  if (!produkt) {
    throw new Error(`Produkt #${idProduktu} neexistuje.`);
  }
  produkt.skladova_zasoba += pridatKusu;
  ulozStavInterni(state);
  return klonuj(produkt);
}

/**
 * Pravidelná kontrola expirovaných dočasných rezervací skladu (TTL 5 min).
 */
export function vyhodnotExpirovaneRezervace(tedMs = Date.now()) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  const expirovane = uklidExpirovaneRezervaceInterni(state, tedMs);
  if (expirovane.length > 0) {
    ulozStavInterni(state);
  }
  return { zmeneno: expirovane.length > 0, expirovane };
}

export function vytvorObjednavku({ kanal, cisloStolu = null, tokenRelace = null, polozky }) {
  inicializujSynchronizaci();

  if (kanal !== KANALY_OBJEDNAVKY.QR && kanal !== KANALY_OBJEDNAVKY.PULT) {
    throw new Error(`Neplatný kanál objednávky: "${kanal}".`);
  }
  if (!Array.isArray(polozky) || polozky.length === 0) {
    throw new Error('Objednávka musí obsahovat alespoň jednu položku.');
  }
  if (kanal === KANALY_OBJEDNAVKY.QR && !cisloStolu) {
    throw new Error('QR objednávka musí mít přiřazeno číslo stolu (REQ-F-02).');
  }

  const state = nactiStavInterni();
  uklidExpirovaneRezervaceInterni(state);
  const kontrola = overDostupnostPolozek(state, polozky);
  if (!kontrola.ok) {
    return {
      ok: false,
      kod: 'NEDOSTATEK_SKLADU',
      nedostupnePolozky: kontrola.nedostupne,
      objednavka: null,
    };
  }

  const cas = tedIso();
  const idObjednavky = state.sekvence.objednavka++;
  const mapaProduktu = new Map(state.produkty.map((p) => [p.id_produktu, p]));

  let celkovaCena = 0;
  const novePolozky = polozky.map((pol) => {
    const produkt = mapaProduktu.get(pol.id_produktu);
    celkovaCena += produkt.cena * pol.mnozstvi;
    return {
      id_polozky: state.sekvence.polozka++,
      id_objednavky: idObjednavky,
      id_produktu: produkt.id_produktu,
      mnozstvi: pol.mnozstvi,
      jednotkova_cena: produkt.cena,
      poznamka: pol.poznamka ? String(pol.poznamka).trim() : null,
    };
  });

  const novaObjednavka = {
    id_objednavky: idObjednavky,
    cislo_stolu: cisloStolu ?? 'S sebou',
    kanal,
    stav: STAVY_OBJEDNAVKY.ROZPRACOVANA,
    celkova_cena: zaokrouhliCenu(celkovaCena),
    cesta_vyrizeni: null,
    cilova_role: null,
    dmn_pravidlo_id: null,
    zpozdena: false,
    sla_limit_pri_zpozdeni_ms: null,
    zpozdeni_notifikace_qr: false,
    token_relace: tokenRelace,
    cas_vytvoreni: cas,
    cas_zaplaceni: null,
    cas_vstupu_do_pripravy: null,
    cas_dokonceni_pripravy: null,
    doba_pripravy_ms: null,
    celkova_doba_vyrizeni_ms: null,
    sla_posun_ms: 0,
    cas_uzavreni: null,
    historie_stavu: [
      {
        od: null,
        do: STAVY_OBJEDNAVKY.ROZPRACOVANA,
        cas,
        duvod: `Vytvoření objednávky (${kanal})`,
      },
    ],
  };

  state.objednavky.push(novaObjednavka);
  state.polozky_objednavky.push(...novePolozky);
  ulozStavInterni(state);

  return {
    ok: true,
    objednavka: klonuj(novaObjednavka),
    polozky: klonuj(novePolozky),
  };
}

/**
 * Upraví položky (a volitelně číslo stolu) objednávky ve stavu Rozpracovana.
 */
export function upravPolozkyObjednavky(idObjednavky, novePolozkyVstup, { cisloStolu } = {}) {
  inicializujSynchronizaci();

  if (!Array.isArray(novePolozkyVstup) || novePolozkyVstup.length === 0) {
    throw new Error('Objednávka musí obsahovat alespoň jednu položku.');
  }

  const state = nactiStavInterni();
  uklidExpirovaneRezervaceInterni(state);
  const objednavka = state.objednavky.find((o) => o.id_objednavky === idObjednavky);
  if (!objednavka) {
    throw new Error(`Objednávka #${idObjednavky} neexistuje.`);
  }
  if (objednavka.stav !== STAVY_OBJEDNAVKY.ROZPRACOVANA) {
    throw new Error(
      `Položky lze upravovat pouze ve stavu Rozpracovana (aktuální stav: ${objednavka.stav}).`
    );
  }

  const kontrola = overDostupnostPolozek(state, novePolozkyVstup, idObjednavky);
  if (!kontrola.ok) {
    return {
      ok: false,
      kod: 'NEDOSTATEK_SKLADU',
      nedostupnePolozky: kontrola.nedostupne,
    };
  }

  const mapaProduktu = new Map(state.produkty.map((p) => [p.id_produktu, p]));
  state.polozky_objednavky = state.polozky_objednavky.filter(
    (p) => p.id_objednavky !== idObjednavky
  );

  let celkovaCena = 0;
  const ulozenePolozky = novePolozkyVstup.map((pol) => {
    const produkt = mapaProduktu.get(pol.id_produktu);
    celkovaCena += produkt.cena * pol.mnozstvi;
    return {
      id_polozky: state.sekvence.polozka++,
      id_objednavky: idObjednavky,
      id_produktu: produkt.id_produktu,
      mnozstvi: pol.mnozstvi,
      jednotkova_cena: produkt.cena,
      poznamka: pol.poznamka ? String(pol.poznamka).trim() : null,
    };
  });

  objednavka.celkova_cena = zaokrouhliCenu(celkovaCena);
  if (cisloStolu) {
    objednavka.cislo_stolu = cisloStolu;
  }
  state.polozky_objednavky.push(...ulozenePolozky);
  ulozStavInterni(state);

  return {
    ok: true,
    objednavka: klonuj(objednavka),
    polozky: klonuj(ulozenePolozky),
  };
}

export function zahajPlatbuSRezervaci(idObjednavky) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  uklidExpirovaneRezervaceInterni(state);
  const objednavka = state.objednavky.find((o) => o.id_objednavky === idObjednavky);

  if (!objednavka) {
    throw new Error(`Objednávka #${idObjednavky} neexistuje.`);
  }
  if (
    objednavka.stav !== STAVY_OBJEDNAVKY.ROZPRACOVANA &&
    objednavka.stav !== STAVY_OBJEDNAVKY.NEZAPLACENA
  ) {
    throw new Error(`Rezervaci pro platbu nelze zahájit ze stavu "${objednavka.stav}".`);
  }

  const polozky = state.polozky_objednavky.filter((p) => p.id_objednavky === idObjednavky);
  const kontrola = overDostupnostPolozek(state, polozky, idObjednavky);
  const cas = tedIso();

  if (!kontrola.ok) {
    uvolniRezervaci(state, idObjednavky);
    if (objednavka.stav === STAVY_OBJEDNAVKY.NEZAPLACENA) {
      prevedStavObjednavky(
        objednavka,
        STAVY_OBJEDNAVKY.ROZPRACOVANA,
        'Re-validace skladu před opakováním platby selhala',
        cas
      );
      ulozStavInterni(state);
    }
    return {
      ok: false,
      kod: 'NEDOSTATEK_SKLADU',
      nedostupnePolozky: kontrola.nedostupne,
      objednavka: klonuj(objednavka),
    };
  }

  zapisRezervaci(state, idObjednavky, kontrola.agregovanePozadavky, cas);
  prevedStavObjednavky(
    objednavka,
    STAVY_OBJEDNAVKY.CEKA_NA_PLATBU,
    'Atomická dočasná rezervace skladu a odeslání k platbě',
    cas
  );
  ulozStavInterni(state);

  return {
    ok: true,
    objednavka: klonuj(objednavka),
  };
}

export function zpracujPlatbuAtomicky(
  idObjednavky,
  { metoda, vysledek = STAVY_PLATBY.AUTORIZOVANA, duvodZamitnuti = 'Platba zamítnuta' }
) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  uklidExpirovaneRezervaceInterni(state);
  const objednavka = state.objednavky.find((o) => o.id_objednavky === idObjednavky);

  if (!objednavka) {
    throw new Error(`Objednávka #${idObjednavky} neexistuje.`);
  }

  overKompatibilituMetodyAKanalu(objednavka.kanal, metoda);

  if (vysledek !== STAVY_PLATBY.AUTORIZOVANA && vysledek !== STAVY_PLATBY.ZAMITNUTA) {
    throw new Error(`Neplatný výsledek platby: "${vysledek}".`);
  }
  if (metoda === METODY_PLATBY.HOTOVOST && vysledek === STAVY_PLATBY.ZAMITNUTA) {
    throw new Error('Hotovostní platbu v POS nelze zaznamenat jako zamítnutou.');
  }

  const maAutorizovanouPlatbu = state.platby.some(
    (p) =>
      p.id_objednavky === idObjednavky && p.stav_platby === STAVY_PLATBY.AUTORIZOVANA
  );
  if (maAutorizovanouPlatbu) {
    throw new Error(`Objednávka #${idObjednavky} již má zaevidovanou autorizovanou platbu.`);
  }

  const polozky = state.polozky_objednavky.filter((p) => p.id_objednavky === idObjednavky);
  if (polozky.length === 0) {
    throw new Error(`Objednávka #${idObjednavky} neobsahuje žádné položky.`);
  }

  const cas = tedIso();

  if (
    metoda !== METODY_PLATBY.HOTOVOST &&
    (objednavka.stav === STAVY_OBJEDNAVKY.ROZPRACOVANA ||
      objednavka.stav === STAVY_OBJEDNAVKY.NEZAPLACENA)
  ) {
    const predKontrola = overDostupnostPolozek(state, polozky, idObjednavky);
    if (!predKontrola.ok) {
      uvolniRezervaci(state, idObjednavky);
      if (objednavka.stav === STAVY_OBJEDNAVKY.NEZAPLACENA) {
        prevedStavObjednavky(
          objednavka,
          STAVY_OBJEDNAVKY.ROZPRACOVANA,
          'Re-validace skladu před platbou selhala',
          cas
        );
        ulozStavInterni(state);
      }
      return {
        ok: false,
        kod: 'NEDOSTATEK_SKLADU',
        nedostupnePolozky: predKontrola.nedostupne,
        objednavka: klonuj(objednavka),
        platba: null,
        uctenka: null,
      };
    }

    zapisRezervaci(state, idObjednavky, predKontrola.agregovanePozadavky, cas);
    prevedStavObjednavky(
      objednavka,
      STAVY_OBJEDNAVKY.CEKA_NA_PLATBU,
      'Zahájení autorizace platby s dočasnou rezervací skladu',
      cas
    );
  }

  if (vysledek === STAVY_PLATBY.ZAMITNUTA) {
    uvolniRezervaci(state, idObjednavky);

    const zamitnutaPlatba = {
      id_platby: state.sekvence.platba++,
      id_objednavky: idObjednavky,
      metoda,
      castka: objednavka.celkova_cena,
      stav_platby: STAVY_PLATBY.ZAMITNUTA,
      cas_pokusu: cas,
      id_transakce_brany: null,
    };

    state.platby.push(zamitnutaPlatba);
    prevedStavObjednavky(objednavka, STAVY_OBJEDNAVKY.NEZAPLACENA, duvodZamitnuti, cas);
    ulozStavInterni(state);

    return {
      ok: false,
      kod: 'PLATBA_ZAMITNUTA',
      objednavka: klonuj(objednavka),
      platba: klonuj(zamitnutaPlatba),
      uctenka: null,
    };
  }

  const kontrolaSkladu = overDostupnostPolozek(state, polozky, idObjednavky);
  if (!kontrolaSkladu.ok) {
    uvolniRezervaci(state, idObjednavky);
    if (objednavka.stav === STAVY_OBJEDNAVKY.NEZAPLACENA) {
      prevedStavObjednavky(
        objednavka,
        STAVY_OBJEDNAVKY.ROZPRACOVANA,
        'Re-validace skladu při přepnutí na hotovost selhala',
        cas
      );
      ulozStavInterni(state);
    } else if (objednavka.stav === STAVY_OBJEDNAVKY.CEKA_NA_PLATBU) {
      prevedStavObjednavky(
        objednavka,
        STAVY_OBJEDNAVKY.NEZAPLACENA,
        'Nedostatečná zásoba při dokončení transakce (odmítnuto bez stržení)',
        cas
      );
      ulozStavInterni(state);
    }

    return {
      ok: false,
      kod: 'NEDOSTATEK_SKLADU',
      nedostupnePolozky: kontrolaSkladu.nedostupne,
      objednavka: klonuj(objednavka),
      platba: null,
      uctenka: null,
    };
  }

  for (const [idProduktu, mnozstvi] of kontrolaSkladu.agregovanePozadavky.entries()) {
    const produkt = state.produkty.find((p) => p.id_produktu === idProduktu);
    produkt.skladova_zasoba -= mnozstvi;
  }
  uvolniRezervaci(state, idObjednavky);

  const autorizovanaPlatba = {
    id_platby: state.sekvence.platba++,
    id_objednavky: idObjednavky,
    metoda,
    castka: objednavka.celkova_cena,
    stav_platby: STAVY_PLATBY.AUTORIZOVANA,
    cas_pokusu: cas,
    id_transakce_brany:
      metoda === METODY_PLATBY.HOTOVOST
        ? null
        : vygenerujIdTransakce(idObjednavky, metoda, cas),
  };
  state.platby.push(autorizovanaPlatba);
  objednavka.cas_zaplaceni = cas;

  prevedStavObjednavky(
    objednavka,
    STAVY_OBJEDNAVKY.ZAPLACENA_PRIJATA,
    `Platba autorizována (${metoda})`,
    cas
  );

  const fiskalniKod = vygenerujFiskalniKod(idObjednavky, cas);
  const formaDoruceni =
    objednavka.kanal === KANALY_OBJEDNAVKY.QR
      ? FORMY_UCTENKY.ELEKTRONICKA_QR
      : FORMY_UCTENKY.TISTENA_POS;

  const novaUctenka = {
    id_uctenky: state.sekvence.uctenka++,
    id_objednavky: idObjednavky,
    fiskalni_kod: fiskalniKod,
    datum_vystaveni: cas,
    forma_doruceni: formaDoruceni,
    url_dokladu: `#uctenka/${fiskalniKod}`,
  };
  state.uctenky.push(novaUctenka);

  const obsahujeNapoj = odvodObsahujeNapoj(polozky, state.produkty);
  const dmnVysledek = vyhodnotDMN(obsahujeNapoj, objednavka.kanal);
  const cilovyStav = mapujDMNNaStav(dmnVysledek);

  objednavka.cesta_vyrizeni = dmnVysledek.cestaVyrizeni;
  objednavka.cilova_role = dmnVysledek.cilovaRole;
  objednavka.dmn_pravidlo_id = dmnVysledek.pravidloId;

  if (cilovyStav === STAVY_OBJEDNAVKY.V_PRIPRAVE) {
    objednavka.cas_vstupu_do_pripravy = cas;
  }

  prevedStavObjednavky(
    objednavka,
    cilovyStav,
    `DMN pravidlo #${dmnVysledek.pravidloId}: ${dmnVysledek.cestaVyrizeni}`,
    cas
  );

  ulozStavInterni(state);

  return {
    ok: true,
    objednavka: klonuj(objednavka),
    platba: klonuj(autorizovanaPlatba),
    uctenka: klonuj(novaUctenka),
    dmn: dmnVysledek,
  };
}

export function zrusObjednavku(idObjednavky, duvod = 'Objednávka zrušena uživatelem') {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  const objednavka = state.objednavky.find((o) => o.id_objednavky === idObjednavky);

  if (!objednavka) {
    throw new Error(`Objednávka #${idObjednavky} neexistuje.`);
  }

  uvolniRezervaci(state, idObjednavky);
  prevedStavObjednavky(objednavka, STAVY_OBJEDNAVKY.NEDOKONCENA, duvod);
  ulozStavInterni(state);

  return klonuj(objednavka);
}

/**
 * UC-05 (Barista – KDS): Před zastavením časovače finálně vyhodnotí SLA, poté zmrazí dobu přípravy.
 */
export function potvrdPripravuKDS(idObjednavky) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  const objednavka = state.objednavky.find((o) => o.id_objednavky === idObjednavky);

  if (!objednavka) {
    throw new Error(`Objednávka #${idObjednavky} neexistuje.`);
  }

  const cas = tedIso();
  const casMs = Date.parse(cas);
  const aktivniLimitMs = state.nastaveni?.sla_limit_ms || SLA_LIMIT_REALNY_MS;
  const dobaPripravyMs = vypocitejUplynulyCasSLA(objednavka, casMs);

  if (
    objednavka.stav === STAVY_OBJEDNAVKY.V_PRIPRAVE &&
    !objednavka.zpozdena &&
    dobaPripravyMs >= aktivniLimitMs
  ) {
    oznacZpozdeniObjednavky(objednavka, aktivniLimitMs, cas);
  }

  objednavka.cas_dokonceni_pripravy = cas;
  objednavka.doba_pripravy_ms = dobaPripravyMs;

  prevedStavObjednavky(
    objednavka,
    STAVY_OBJEDNAVKY.PRIPRAVENA_K_VYDEJI,
    'Barista potvrdil přípravu a zkompletování (KDS) – SLA časovač zastaven',
    cas
  );
  ulozStavInterni(state);

  return klonuj(objednavka);
}

export function uzavriObjednavku(idObjednavky) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  const objednavka = state.objednavky.find((o) => o.id_objednavky === idObjednavky);

  if (!objednavka) {
    throw new Error(`Objednávka #${idObjednavky} neexistuje.`);
  }

  const cas = tedIso();
  const duvod =
    objednavka.stav === STAVY_OBJEDNAVKY.K_OKAMZITEMU_VYDEJI
      ? 'Obsluha potvrdila okamžitý výdej u pultu a uzavřela objednávku'
      : 'Obsluha potvrdila naservírování a uzavřela objednávku';

  objednavka.cas_uzavreni = cas;
  if (objednavka.cas_zaplaceni) {
    objednavka.celkova_doba_vyrizeni_ms = Math.max(
      0,
      Date.parse(cas) - Date.parse(objednavka.cas_zaplaceni) + (objednavka.sla_posun_ms || 0)
    );
  }

  prevedStavObjednavky(objednavka, STAVY_OBJEDNAVKY.UZAVRENA_ARCHIVOVANA, duvod, cas);
  ulozStavInterni(state);

  return klonuj(objednavka);
}

export function vypocitejUplynulyCasSLA(objednavka, tedMs = Date.now()) {
  const startIso = objednavka.cas_zaplaceni || objednavka.cas_vstupu_do_pripravy;
  if (!startIso) {
    return 0;
  }
  const konecMs = objednavka.cas_dokonceni_pripravy
    ? Date.parse(objednavka.cas_dokonceni_pripravy)
    : tedMs;
  const startMs = Date.parse(startIso);
  return Math.max(0, konecMs - startMs + (objednavka.sla_posun_ms || 0));
}

export function vyhodnotSLACasovace(tedMs = Date.now()) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  const aktivniLimitMs = state.nastaveni?.sla_limit_ms || SLA_LIMIT_REALNY_MS;

  let dosloKeZmene = false;
  const noveZpozdene = [];
  const cas = tedIso();

  for (const objednavka of state.objednavky) {
    if (objednavka.stav !== STAVY_OBJEDNAVKY.V_PRIPRAVE || objednavka.zpozdena) {
      continue;
    }

    const uplynuloMs = vypocitejUplynulyCasSLA(objednavka, tedMs);
    if (uplynuloMs >= aktivniLimitMs) {
      oznacZpozdeniObjednavky(objednavka, aktivniLimitMs, cas);
      dosloKeZmene = true;
      noveZpozdene.push(objednavka.id_objednavky);
    }
  }

  if (dosloKeZmene) {
    ulozStavInterni(state);
  }

  return { zmeneno: dosloKeZmene, noveZpozdene };
}

export function posunSLACasO10Minut(idObjednavky = null) {
  inicializujSynchronizaci();
  const state = nactiStavInterni();
  let zmeneno = false;

  for (const objednavka of state.objednavky) {
    if (objednavka.stav !== STAVY_OBJEDNAVKY.V_PRIPRAVE) {
      continue;
    }
    if (idObjednavky !== null && objednavka.id_objednavky !== idObjednavky) {
      continue;
    }
    objednavka.sla_posun_ms = (objednavka.sla_posun_ms || 0) + SLA_LIMIT_REALNY_MS;
    zmeneno = true;
  }

  if (zmeneno) {
    ulozStavInterni(state);
  }

  return vyhodnotSLACasovace();
}