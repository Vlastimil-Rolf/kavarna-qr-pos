/**
 * Modul RBAC a správy relace: Integrovaný kavárenský systém (QR + POS)
 * Pokrývá: REQ-NF-04 (PIN ochrana POS/KDS, unikátní token relace stolu pro QR)
 */

export const ROLE_PINY = Object.freeze({
  pos: '1111',
  kds: '2222',
});

export const ROLE_POPISKY = Object.freeze({
  qr: 'Zákazník (QR)',
  pos: 'Obsluha (POS & Výdej)',
  kds: 'Barista (KDS)',
});

const SESSION_KEYS = Object.freeze({
  TOKEN_PREFIX: 'iks_qr_session_token_',
  POS_AUTH: 'iks_auth_pos',
  KDS_AUTH: 'iks_auth_kds',
});

function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function vygenerujKryptoToken() {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const bajty = new Uint8Array(6);
    window.crypto.getRandomValues(bajty);
    const hex = Array.from(bajty, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    return `TBL-${hex}`;
  }
  return `TBL-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
}

/**
 * Vrátí existující nebo vygeneruje nový kryptografický token relace vázaný na konkrétní stůl (QR).
 */
export function ziskejNeboVytvorTokenRelace(stul = 'Stůl 1') {
  const klic = `${SESSION_KEYS.TOKEN_PREFIX}${stul}`;
  let token = window.sessionStorage.getItem(klic);
  if (!token) {
    token = vygenerujKryptoToken();
    window.sessionStorage.setItem(klic, token);
  }
  return token;
}

/**
 * Ověří, zda byl stůl předán explicitně přes URL parametr ?stul=1..10 (simulace naskenovaného QR kódu).
 */
export function jeStulZamcenZUrl() {
  const params = new URLSearchParams(window.location.search);
  const cislo = Number.parseInt(params.get('stul'), 10);
  return Number.isInteger(cislo) && cislo >= 1 && cislo <= 10;
}

/**
 * Načte číslo stolu z URL parametru ?stul=1..10 (simulace skenu stolního QR kódu).
 */
export function nactiStulZUrl() {
  const params = new URLSearchParams(window.location.search);
  const cislo = Number.parseInt(params.get('stul'), 10);
  if (Number.isInteger(cislo) && cislo >= 1 && cislo <= 10) {
    return `Stůl ${cislo}`;
  }
  return 'Stůl 1';
}

/**
 * Načte výchozí pohled z URL parametru ?role=qr|pos|kds.
 */
export function nactiRoliZUrl() {
  const params = new URLSearchParams(window.location.search);
  const role = (params.get('role') || '').toLowerCase();
  return role === 'pos' || role === 'kds' || role === 'qr' ? role : 'qr';
}

/**
 * Ověří, zda má aktuální relace oprávnění pro danou roli (QR je neautentizovaný vstup).
 */
export function jeRolePrihlasena(role) {
  if (role === 'qr') return true;
  const klic = role === 'pos' ? SESSION_KEYS.POS_AUTH : SESSION_KEYS.KDS_AUTH;
  return window.sessionStorage.getItem(klic) === '1';
}

/**
 * Ověří zadaný PIN a při shodě přihlásí roli v aktuální relaci prohlížeče.
 *
 * @param {'pos'|'kds'} role
 * @param {string} zadanyPin
 * @returns {{ ok: boolean, chyba: string|null }}
 */
export function overAPrihlasPin(role, zadanyPin) {
  const ocekavany = ROLE_PINY[role];
  if (!ocekavany) {
    return { ok: false, chyba: `Neznámá chráněná role: "${role}".` };
  }

  if (String(zadanyPin ?? '').trim() === ocekavany) {
    const klic = role === 'pos' ? SESSION_KEYS.POS_AUTH : SESSION_KEYS.KDS_AUTH;
    window.sessionStorage.setItem(klic, '1');
    return { ok: true, chyba: null };
  }

  return {
    ok: false,
    chyba: `Neplatný PIN pro roli ${ROLE_POPISKY[role]}.`,
  };
}

/**
 * Odhlásí roli POS nebo KDS.
 */
export function odhlasRoli(role) {
  if (role === 'pos') {
    window.sessionStorage.removeItem(SESSION_KEYS.POS_AUTH);
  } else if (role === 'kds') {
    window.sessionStorage.removeItem(SESSION_KEYS.KDS_AUTH);
  }
}

/**
 * Vykreslí přihlašovací PIN bránu pro neautentizovaný vstup do POS nebo KDS (REQ-NF-04).
 */
export function renderPinBrana(role, pinChyba = null, pinDraft = '') {
  const nazev = ROLE_POPISKY[role] || role;
  const napoveda = ROLE_PINY[role] || '';
  return `
    <section class="card pin-gate">
      <h2>Přihlášení role: ${esc(nazev)}</h2>
      <p class="muted">Rozhraní je chráněno PINem (REQ-NF-04). Demo PIN: <code>${esc(napoveda)}</code></p>
      ${pinChyba ? `<div class="alert alert-danger">${esc(pinChyba)}</div>` : ''}
      <form id="pin-form" class="pin-form" data-role="${esc(role)}">
        <input
          type="password"
          id="pin-input"
          class="input input-full"
          inputmode="numeric"
          maxlength="8"
          placeholder="Zadejte PIN"
          value="${esc(pinDraft)}"
          autocomplete="off"
          required
        />
        <button type="submit" class="btn btn-primary">Přihlásit</button>
      </form>
    </section>
  `;
}