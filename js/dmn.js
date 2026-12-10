/**
 * DMN modul: Urceni_cesty_vyrizeni_objednavky
 * Hit Policy: UNIQUE (pravidla jsou vzájemně disjunktní a úplná)
 * Zdroj: OMO1 Ú4 / Ú5 (REQ-F-08, kap. 7.1)
 */

export const DMN_META = Object.freeze({
  nazev: 'Urceni_cesty_vyrizeni_objednavky',
  hitPolicy: 'UNIQUE',
});

export const DMN_CESTY = Object.freeze({
  EXPRESNI_VYDEJ: 'Expresní výdej (zaplaceno)',
  OKAMZITY_VYDEJ_PULT: 'Okamžitý výdej u pultu',
  STANDARDNI_BAR: 'Standardní příprava na baru',
});

export const DMN_ROLE = Object.freeze({
  OBSLUHA: 'Obsluha',
  BARISTA_OBSLUHA: 'Barista -> Obsluha',
});

/**
 * Deklarativní definice všech 4 pravidel DMN tabulky.
 */
export const DMN_PRAVIDLA = Object.freeze([
  Object.freeze({
    pravidloId: 1,
    obsahujeNapoj: 'Ne',
    kanalObjednavky: 'QR',
    cestaVyrizeni: DMN_CESTY.EXPRESNI_VYDEJ,
    cilovaRole: DMN_ROLE.OBSLUHA,
    anotace: 'Jen hotový dezert přes QR – obchází baristu',
  }),
  Object.freeze({
    pravidloId: 2,
    obsahujeNapoj: 'Ne',
    kanalObjednavky: 'Pult',
    cestaVyrizeni: DMN_CESTY.OKAMZITY_VYDEJ_PULT,
    cilovaRole: DMN_ROLE.OBSLUHA,
    anotace: 'Jen hotový dezert u pultu – ihned vydáno',
  }),
  Object.freeze({
    pravidloId: 3,
    obsahujeNapoj: 'Ano',
    kanalObjednavky: 'QR',
    cestaVyrizeni: DMN_CESTY.STANDARDNI_BAR,
    cilovaRole: DMN_ROLE.BARISTA_OBSLUHA,
    anotace: 'QR objednávka s nápojem jde do subprocesu',
  }),
  Object.freeze({
    pravidloId: 4,
    obsahujeNapoj: 'Ano',
    kanalObjednavky: 'Pult',
    cestaVyrizeni: DMN_CESTY.STANDARDNI_BAR,
    cilovaRole: DMN_ROLE.BARISTA_OBSLUHA,
    anotace: 'Pultová objednávka s nápojem jde do subprocesu',
  }),
]);

const POVOLENE_OBSAHUJE_NAPOJ = new Set(['Ano', 'Ne']);
const POVOLENE_KANALY = new Set(['QR', 'Pult']);

/**
 * Deterministicky vyhodnotí DMN tabulku Urceni_cesty_vyrizeni_objednavky (Hit Policy: UNIQUE).
 *
 * @param {'Ano'|'Ne'} obsahujeNapoj
 * @param {'QR'|'Pult'} kanalObjednavky
 * @returns {{ pravidloId: number, cestaVyrizeni: string, cilovaRole: string }}
 */
export function vyhodnotDMN(obsahujeNapoj, kanalObjednavky) {
  if (!POVOLENE_OBSAHUJE_NAPOJ.has(obsahujeNapoj)) {
    throw new TypeError(
      `Neplatný vstup DMN "obsahujeNapoj": "${obsahujeNapoj}". Očekáváno "Ano" nebo "Ne".`
    );
  }

  if (!POVOLENE_KANALY.has(kanalObjednavky)) {
    throw new TypeError(
      `Neplatný vstup DMN "kanalObjednavky": "${kanalObjednavky}". Očekáváno "QR" nebo "Pult".`
    );
  }

  const shody = DMN_PRAVIDLA.filter(
    (pravidlo) =>
      pravidlo.obsahujeNapoj === obsahujeNapoj &&
      pravidlo.kanalObjednavky === kanalObjednavky
  );

  if (shody.length !== 1) {
    throw new Error(
      `Porušení DMN Hit Policy UNIQUE (${DMN_META.nazev}): nalezeno ${shody.length} shod pro (${obsahujeNapoj}, ${kanalObjednavky}).`
    );
  }

  const { pravidloId, cestaVyrizeni, cilovaRole } = shody[0];
  return { pravidloId, cestaVyrizeni, cilovaRole };
}

/**
 * Odvodí vstupní parametr DMN obsahujeNapoj ("Ano" / "Ne") z položek objednávky a katalogu produktů.
 * (Ú5 kap. 6.1 – Poznámka k odvozeným atributům pro DMN)
 *
 * @param {Array<{ id_produktu: number }>} polozkyObjednavky
 * @param {Array<{ id_produktu: number, kategorie: 'Napoj'|'Dezert' }>} produkty
 * @returns {'Ano'|'Ne'}
 */
export function odvodObsahujeNapoj(polozkyObjednavky, produkty) {
  if (!Array.isArray(polozkyObjednavky) || polozkyObjednavky.length === 0) {
    throw new Error('Nelze vyhodnotit DMN pro objednávku bez položek.');
  }

  const mapaProduktu = new Map(produkty.map((p) => [p.id_produktu, p]));

  for (const polozka of polozkyObjednavky) {
    const produkt = mapaProduktu.get(polozka.id_produktu);
    if (!produkt) {
      throw new Error(`Neznámý produkt s id_produktu=${polozka.id_produktu}.`);
    }
    if (produkt.kategorie === 'Napoj') {
      return 'Ano';
    }
  }

  return 'Ne';
}

/**
 * Namapuje výsledek DMN tabulky na cílový provozní stav objednávky po průchodu Zaplacena_Prijata.
 * (REQ-F-08, Ú5 kap. 6.2)
 *
 * @param {{ pravidloId: number, cestaVyrizeni: string, cilovaRole: string }} dmnVysledek
 * @returns {'V_priprave'|'K_expresnimu_vydeji'|'K_okamzitemu_vydeji'}
 */
export function mapujDMNNaStav(dmnVysledek) {
  switch (dmnVysledek.pravidloId) {
    case 1:
      return 'K_expresnimu_vydeji';
    case 2:
      return 'K_okamzitemu_vydeji';
    case 3:
    case 4:
      return 'V_priprave';
    default:
      throw new Error(`Neznámé pravidloId z DMN: ${dmnVysledek?.pravidloId}`);
  }
}