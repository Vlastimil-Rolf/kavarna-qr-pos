# Integrovaný kavárenský systém (QR + POS)

**Předmět:** Objektové modelování 1 (OMO1) – Ú6 (Spustitelný webový prototyp)  
**Tým:** `TOM_8` (Vlastimil Rolf, Martin Šimek)  
**Živá verze (GitHub Pages):** `[https://<uzivatel>.github.io/<nazev-repozitare>/](https://vlastimil-rolf.github.io/kavarna-qr-pos/)`

Klientský webový prototyp postavený výhradně na čistém **HTML5, CSS3 a modulárním vanilla ES6 JavaScriptu** (bez frameworků, bez build kroku a bez externích závislostí). Data jsou perzistována v `localStorage` a v reálném čase synchronizována mezi otevřenými kartami prohlížeče přes událost `window 'storage'` a `BroadcastChannel`.

---

## Role a přístupové údaje pro hodnotitele

| Role | Pohled v aplikaci | Přístup / Demo PIN | Pokryté případy užití |
| :--- | :--- | :--- | :--- |
| **Zákazník (QR)** | `Zákazník (QR)` | Bez přihlášení (volitelně `?stul=4`) | UC-01, UC-02 |
| **Obsluha (POS & Výdej)** | `Obsluha (POS & Výdej)` | PIN **`1111`** (`?role=pos`) | UC-03, UC-04 |
| **Barista (KDS)** | `Barista (KDS)` | PIN **`2222`** (`?role=kds`) | UC-05 |

> **Poznámka k bezpečnosti prototypu (REQ-NF-04):** Veřejně zobrazené demo PINy v testovací liště a uložení přihlášení v klientském `sessionStorage` slouží výhradně pro snadnou obhajobu statického prototypu na GitHub Pages. V produkčním nasazení by autentizace rolí, validace tokenu relace stolu a atomická transakce skladu probíhaly na straně backendu.

---

## Jak aplikaci otestovat za 2 minuty

V horní liště je k dispozici **Testovací panel pro hodnotitele** s tlačítkem **Resetovat demo data**, tlačítkem **+10 min SLA** a přepínačem **SLA limit: Reálný (10 minut) / Demo režim (10 sekund)**.

### 1. Happy Path (QR i POS – `TS-01`, `TS-02`)
1. Otevři aplikaci s parametrem `?stul=4` (šířka 360 px pro ověření responzivity `REQ-NF-03`). *Tiramisu klasik* (`0 ks`) je označeno jako **Vyprodáno** a nelze ho přidat.
2. Přidej **1× Cappuccino** (poznámka např. `ovesné mléko`) a **1× Cheesecake malina**, klikni **Přejít k souhrnu před platbou** → **Potvrdit a zaplatit online** → **Schválit platbu**.
3. Zkontroluj e-účtenku s fiskálním kódem `FIK-...`, přepni na **Barista (KDS)** (PIN `2222`) a klikni **Příprava hotova**.
4. Přepni na **Obsluha (POS & Výdej)** (PIN `1111`), v **Sekci B** klikni **Naservírováno a uzavřít** a ověř aktualizaci stavu v QR pohledu i v **Procesním & DMN Audit Logu** na spodní liště.

### 2. DMN Triage – všechna 4 pravidla (`TS-03`)
* **DMN #1 (`Expresní výdej (zaplaceno)`):** Zaplať v QR pouze dezert → stav `K_expresnimu_vydeji` v POS Sekci B (*Expresní výdej ke stolu – QR*), Baristu na KDS obchází.
* **DMN #2 (`Okamžitý výdej u pultu`):** Zadej v POS pouze dezert → stav `K_okamzitemu_vydeji` s přímým tlačítkem **Vydáno u pultu a uzavřít** v náhledu účtenky i v samostatném sloupci POS Sekce B (mimo KDS i mimo QR expresní frontu).
* **DMN #3 a #4 (`Standardní příprava na baru`):** Jakákoliv QR nebo pultová objednávka obsahující nápoj → stav `V_priprave` na KDS Baristy.

### 3. Čtyři klíčové výjimky (`TS-04` až `TS-07`)
* **Souběh posledního kusu (`AC-02`):** Otevři aplikaci ve 2 kartách (`?stul=1` a `?stul=2`). Vlož do košíku poslední `1 ks` *Pistáciového croissantu* v obou kartách. V Kartě 1 zaplať → v Kartě 2 se do 2 s položka označí jako **Vyprodáno**, pokus o platbu se zablokuje a nabídne odebrání vyprodané položky.
* **Zamítnutí online platby (`AC-04`):** V QR platební bráně klikni **Simulovat zamítnutí platby** → stav `Nezaplacena`, sklad zůstane beze změny, účtenka nevznikne; otestuj **Zkusit zaplatit znovu** i **Zrušit objednávku** (`Nedokoncena`).
* **Selhání POS terminálu (`REQ-F-13`):** V POS Sekci A zvol **Platební terminál (karta)** → **Simulovat chybu terminálu** → rezervace se uvolní (`Nezaplacena`) a jedním klikem lze **Přepnout na Hotovost a dokončit** (při vyprodání položky mezitím se objednávka vrátí do pultového účtu `Rozpracovana` k úpravě či stornu).
* **Překročení SLA přípravy (`AC-05`):** Přepni v horní liště SLA limit na **Demo režim (10 sekund)** a zaplať QR objednávku s nápojem (případně klikni **+10 min SLA**). Po překročení limitu se nastaví `zpozdena = true`, karta se červeně zvýrazní na KDS i v POS a Zákazník v QR uvidí omluvné upozornění (u pultových objednávek se QR notifikace negeneruje).

---

## Lokální spuštění

Protože aplikace používá nativní ES6 moduly (`<script type="module">`), je nutné ji otevřít přes lokální HTTP server (nikoli přes `file://`):

```bash
python -m http.server 8000
