# Šapovalai – šeimos programėlė

FamilyWall tipo programėlė: kalendorius, sąrašai ir užduotys, pokalbiai ir nuotraukos, vietos, kontaktai, dokumentai, receptai, patiekalų planas ir biudžetas.

- Duomenys: Supabase projektas **seimos-siena** (nemokamas planas, Frankfurtas)
- Programėlė: PWA, įsidiegiama iPhone pradžios ekrane per Safari

## Paleidimas per GitHub Pages (nemokama)

1. GitHub Desktop: **File → Add Local Repository** → pasirinkite šį `sapovalai` aplanką → „create a repository“.
2. **Publish repository** → nuimkite varnelę „Keep this code private“ → Publish.
3. github.com → jūsų `sapovalai` repozitorija → **Settings → Pages** → Source: *Deploy from a branch*, Branch: `main`, aplankas `/ (root)` → Save.
4. Po 1–2 min. programėlė veiks adresu `https://JŪSŲ-VARTOTOJAS.github.io/sapovalai/`.

## Supabase nustatymai (vieną kartą)

Supabase → projektas **seimos-siena** → **Authentication**:
- **URL Configuration → Site URL**: įrašykite GitHub Pages adresą (žr. aukščiau).
- Arba **Sign In / Providers → Email** išjunkite „Confirm email“, jei nenorite el. pašto patvirtinimo.

## Įdiegimas į iPhone

Safari atidarykite adresą → **Bendrinti** → **Pridėti prie pradžios ekrano**.

## Šeimos narių pakvietimas

Programėlėje: **Daugiau → Nustatymai → Siųsti pakvietimą**. Narys užsiregistruoja ir įveda 6 simbolių kodą.

## Failai

| Failas | Paskirtis |
|---|---|
| `index.html` | puslapio karkasas |
| `app.js` | visa programėlės logika |
| `styles.css` | išvaizda |
| `config.js` | Supabase adresas ir viešas raktas |
| `manifest.webmanifest`, `sw.js`, `icons/` | įdiegimas į telefoną |

Viešas raktas `config.js` faile yra saugus: kiekviena šeima mato tik savo duomenis (Row Level Security taisyklės duomenų bazėje).
