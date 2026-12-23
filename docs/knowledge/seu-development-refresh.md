# SEU Development Refresh: სესიის შეჯამება

> გადაცემის დოკუმენტი გუნდისთვის, რომელიც პროექტს ამ ჩატზე წვდომის გარეშე აგრძელებს.
> შედგენილია 2026-12-07-ს, რეპოზიტორიისა და git-ის ისტორიის მიხედვით (ბოლო commit `5298dc6`).
> სადაც ფაქტი ვერ გადამოწმდა, წერია „უცნობია“.

---

## 0. პროექტის ბარათი

**Repo:** `easyvibesuxui-sketch/Seu-development-refresh` (public; GitHub-ზე შეიქმნა 2026-10-04).

**ბრანჩები**
- ერთადერთი ბრანჩია `claude/affectionate-johnson-qoask3`. ის რეპოს default branch-იცაა და ყველაზე ახალიც.
- ბოლო commit: `5298dc6`.
- სხვა ბრანჩი არ ყოფილა და არ არსებობს (GitHub API-ით შემოწმდა).
- ყველა სამუშაო ამ ბრანჩზე commit-დება და push-დება. PR არ იხსნება: ეს მფლობელის წესია.

**Open pull requests:** არცერთი. რეპოში საერთოდ 0 PR-ია, ღიაც და დახურულიც.

**Live ბმულები**
- GitHub Pages: https://easyvibesuxui-sketch.github.io/Seu-development-refresh/
  - `/` შესასვლელი „კარიბჭეა“ (Gate): ვირტუალური ასისტენტი ან საიტი.
  - საიტის მთავარი გვერდი: `/home/`. ინგლისური ვერსია: `/en/…`.
  - მაგალითები: `/projects/varketili/`, `/projects/varketili/v2/` (ბლოკი, „3D“ ტაბით), `/search/`, `/assistant/`.
- Vercel: არ გამოიყენება. `.gitignore`-ში მხოლოდ სტანდარტული `.vercel` ხაზია, deploy არ ყოფილა.
- Figma: ბმული და node id არ ყოფილა. დიზაინის წყაროებია `docs/design/screens/*.jpg` (არსებული საიტის ეკრანები), `docs/design/reference/era-estate-3d-map.mp4` და `docs/design/apartment-profile-template.pdf`.
- ორიგინალი საიტი, რომლის რედიზაინის კონცეფციაცაა ეს პროექტი: https://www.seudevelopment.ge

**Tech stack**
- Next.js `16.3.8` (App Router, `output: "export"`, `trailingSlash: true`, `images.unoptimized`), React `19.2.8`, TypeScript 5, Tailwind CSS 4 (`@tailwindcss/postcss`).
- ბიბლიოთეკები: GSAP 3, Lenis (smooth scroll), MapLibre GL 6 (OpenFreeMap tiles, OSM data).
- ფონტები:
  - `@fontsource-variable` პაკეტებით: Urbanist, Sofia Sans Semi Condensed, Noto Sans Georgian.
  - ლოკალური ფაილებით: Helvetica Neue LT GEO 45 Light და BPG Rioni Contrast.
- ⚠️ ეს Next-ის ახალი ვერსიაა breaking ცვლილებებით. კოდის წერამდე წაიკითხეთ `node_modules/next/dist/docs/` (იხ. `AGENTS.md`).

**გაშვება, build და ტესტი**
```bash
npm ci                                   # დამოკიდებულებები (Node 22, როგორც CI-ში)
npm run dev                              # ლოკალური dev (predev აკოპირებს MapLibre worker-ს)
NEXT_PUBLIC_BASE_PATH= npm run build     # სტატიკური export → out/ (ლოკალური ტესტისთვის base path-ის გარეშე)
npx -y serve@14 out -l tcp://0.0.0.0:4173   # out/-ის ლოკალური სერვერი
npm run lint                             # eslint
npx tsc --noEmit -p .                    # ტიპების შემოწმება
```
- **Unit/e2e ტესტები:** რეპოში არ არის. ვიზუალურ შემოწმებას ვაკეთებდით Playwright-ის ერთჯერადი სკრიპტებით: სქრინშოტები 1440×900 და 390×844 viewport-ზე. MapLibre/WebGL-ისთვის Chromium-ს სჭირდება `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`.
- **Deploy (`.github/workflows/deploy-pages.yml`):**
  - push `claude/affectionate-johnson-qoask3`-ზე აკეთებს `npm ci`-ს, `node scripts/fetch-voice.mjs`-ს და `npm run build`-ს `NEXT_PUBLIC_BASE_PATH=/Seu-development-refresh`-ით, მერე აქვეყნებს GitHub Pages-ზე.
  - ერთ job-ში მიმდინარეობს და დაახლოებით რამდენიმე წუთს გრძელდება.
- **მედიის workflow (`.github/workflows/media.yml`):** `media/job.json`-ის შეცვლა უშვებს `scripts/media.py`-ს (probe/trim/lipsync ხმისთვის). შედეგებს თვითონ commit-დება იმავე ბრანჩზე.
- **dev კონტეინერის შენიშვნა:** სისტემური `python3` (3.11) Pillow-ს ვერ ტვირთავს. გამოიყენეთ `/usr/local/bin/python3.13 -I`.

---

## 1. მიზანი: რას ვაკეთებდით და რატომ

- **SEU Development** თბილისელი დეველოპერია (seudevelopment.ge). ჩვენ ვაკეთებდით მისი საიტის **დამოუკიდებელ რედიზაინის კონცეფციას (პრეზენტაციას)**. ეს არ არის production საიტი, ბექენდი და რეალური მონაცემები არ აქვს.
- **ამოსავალი:** 2026-10-04-ს არსებული საიტის აუდიტმა (`docs/audit/site-audit.md`) აჩვენა, რომ მისი ყველა `/api/*` 502-ს აბრუნებდა და პროექტები, ბინები და სიახლეები ცარიელი იყო. ანიმაცია და ვიზუალური ძიება სუსტი იყო.
- **ახალი კონცეფციის შემადგენლობა:**
  - პრემიუმ, „ERA estate“-ის სულისკვეთების (era.estate) ვიზუალური ენა: რუკაზე დაფუძნებული hero, scroll-სცენები და ბევრი ჰაერი.
  - ბინის ვიზუალური ძიება: პროექტი → ბლოკი → სართული → ბინა.
  - Airbnb-ის სტილის ბინების ძიება.
  - ბინის პროფილი: 3D, 2D, გეგმა, ვირტუალური ტური, მზის კვლევა და PDF პრეზენტაცია.
  - **ვირტუალური ასისტენტი „მარიამი“:** ვიდეო-კონსულტანტი, რომელიც გაყიდვების ოფისში მაკეტებს აჩვენებს.
- **ვიზუალური მასალა** (რენდერები, ვიდეოები, გეგმები) ძირითადად AI-თი შეიქმნა: Kling, Gemini 3 Pro Image Kling-ის გავლით, ხმა ElevenLabs-ით Higgsfield-ის გავლით.

---

## 2. რა გაკეთდა

### ეკრანები / ფუნქციები
ყველა გვერდი ორენოვანია: ქართული უბრალო გზაზე, ინგლისური `/en/`-ის ქვეშ.

| Route | რა არის | მთავარი ფაილები |
|---|---|---|
| `/` | Gate: მარცხნივ ვირტუალური ასისტენტი, მარჯვნივ საიტი, ფონად ცოცხალი რუკა | `components/gate/Gate.tsx`, `GateMap.tsx` |
| `/home/` | მთავარი: 3D Tbilisi hero-რუკა პროექტების pin-ებით, ძიების ზოლი, პროექტების ფილმ-ლენტი, lifestyle „barrel“, ჩვენ შესახებ, ხედის არჩევა, 360° ინტერიერი, პარტნიორები, კონტაქტი | `screens/HomeScreen.tsx`, `components/hero/*`, `components/home/*` |
| `/projects/` | პროექტების სია | `screens/ProjectsScreen.tsx`, `ui/ProjectCard.tsx` |
| `/projects/varketili/` | პროექტის hero რეალურ აერო-ფოტოზე: ბლოკების pin-ები, ბლოკის close-up, ძიების pill, რომელიც შესაბამის სართულებს ანათებს, მზის კვლევა | `screens/ProjectScreen.tsx`, `project/BlockPicker.tsx`, `project/SunStudy.tsx`, `project/ProjectDetails.tsx` |
| `/projects/varketili/[block]/` (v2, v3, v4, v6, v7) | სართულის მკვლევარი: **გეგმა / 3D / ცხრილი** ტაბები, სართულის ცვლა, ბლოკების მინი-გეგმა, მზის მიმართულება | `screens/BlockScreen.tsx`, `project/FloorExplorer.tsx`, **`project/Floor3D.tsx`** |
| `/search/` | Airbnb-ის სტილის ძიება: ერთი search pill, სწრაფი ფილტრები, ფილტრების პანელი, ბარათების ბადე, ცარიელი მდგომარეობა | `screens/SearchScreen.tsx`, `search/ApartmentSearch.tsx`, `search/SearchPill.tsx` |
| `/apartments/[id]/` | ბინის პროფილი: stage-ის გადამრთველი 3D / 2D / Plan / Tour, ფაქტები, ოთახები, ხედები, მზე, მსგავსი ბინები, ზარის მოთხოვნა | `screens/ApartmentScreen.tsx`, `apartment/*` |
| `/apartments/[id]/presentation/` | ბეჭდვადი PDF პრეზენტაცია (ტელეფონზე ბარათის ვერსია) | `apartment/ApartmentPresentation.tsx` |
| `/about/`, `/contact/`, `/news/`, `/news/[slug]/`, `/card/`, `/privacy/` | კომპანია (ვაკანსიები, შევსების drawer-ით), კონტაქტი, სიახლეები და ვიდეოები, SEU ბარათი (TiltCard), კონფიდენციალურობა | `screens/*`, `about/Hiring.tsx`, `card/TiltCard.tsx`, `news/*` |
| `/assistant/` (+ `/en/assistant/`) | ვირტუალური ასისტენტი მარიამი: კარიდან შესვლა, მისალმება, მაკეტები, სართულის არჩევა მაკეტზე, drawer-ში გეგმა და ბინა, ჩატი შაბლონებით | `assistant/AssistantExperience.tsx`, `AssistantFloorDrawer.tsx`, `data/assistant.ts`, `data/chat.ts`, `docs/assistant.md` |
| `/assistant/presentation/` | ასისტენტის ბეჭდვადი პრეზენტაცია (ენა `?lang=`-ით) | `assistant/AssistantPresentation.tsx` |

### ამ სესიის ბოლო რაუნდი (2026-11-16)
მომხმარებელმა სამი სურათით სამი რამ მოითხოვა:

1. **მზის კვლევა, ამინდის აპის სლაიდერის მსგავსად** (commit `1dc56c7`). ✅
   - ერთი დღის სლაიდერი (`.sun-track`) ქვედა მინის ზოლში, მარცხნივ საათით.
   - ნიშნულები: მზის ამოსვლა, შუადღე, მზის ჩასვლა, ღამე. თითოეულზე დაჭერა იმ დროზე გადადის.
   - პარამეტრების ღილაკი ხსნის თარიღის სლაიდერს, „ახლა“-ს, დაკვრას და ციფრებს.
   - ფაილები: `SunStudy.tsx`, `Icon.tsx` (ახალი ხატულები `sunrise`, `cloudSun`, `moon`, `settings`), `globals.css`.
   - იქვე გასწორდა BlockPicker-ის ქვედა ფილტრების ზოლი (`pointer-events-none`), რომელიც მზის ღილაკს ფარავდა.
2. **სართულის გეგმა 3D-ში, ჩაზუმვით, 360° დრაგით და ბინის არჩევით** (commit `5298dc6`). ✅
   - ახალი ტაბი „3D“ სართულის მკვლევარში (`Floor3D.tsx`). დეტალები ქვემოთ, მე-4 სექციაში.
3. **მარიამის ეკრანზე მაკეტების ლეიბლები „დასრულებული / მიმდინარე“** (commit `1dc56c7`). ✅
   - თითო ლეიბლს აქვს სახელი და მეორე ხაზზე სტატუსის წერტილი: მწვანე, თუ დასრულებულია, ნარინჯისფერი `#f2a65a`, თუ მიმდინარეა.
   - ფაილი: `AssistantExperience.tsx`, სტატუსი `projects`-დან და `statusIn`-დან.

### AIL-183 (2026-12-18): პლანშეტი, ხელი, ჰოლოგრამა, მზე მთელ საიტზე
მფლობელის მოთხოვნა: ასისტენტში მარიამი პლანშეტს გაწვდის, პლანშეტზე მაუსის ნაცვლად ხელი მოძრაობს, შენობა ჰოლოგრამაა და სართული იხსნება, მზის სლაიდერი მთელ საიტზეა. დეტალები: `docs/assistant.md` („The tablet“ და „Time of day“).

- **პლანშეტი** (`assistant/AssistantTablet.tsx`): ვარკეთილის მაკეტზე „პლანშეტზე ნახვა“, სართულის ზოლი, ფორმა ან ჩატი ხსნის. შესავალი ერთი კლიპია (`INTRO_CLIP` = `walkin-greet-handover`, Kling 2.5, 10 წმ): კარიდან შესვლა, მარიამის მისალმება და პლანშეტის გადმოცემა; საღამოს და ღამით კლიპი საიტის საათით თანდათან მუქდება. უკანა ფონზე იგივე ოთახია, უფრო ფართო (`ROOM_WIDE`, დღის/საღამოს/ღამის ვერსიები), რომ ხედი მარცხნივ და მარჯვნივ მეტად შემობრუნდეს. ვარკეთილის გახსნისას დღისით მარიამი მაკეტზე მიუთითებს (`TURN_CLIPS`, `CLIP_FRAME`-ზე, AIL-282). Reduced motion-ზე კლიპები გამოტოვებულია.
- **ჰოლოგრამა** (`assistant/HoloBlock.tsx`): ბლოკი ცისფერი სართულების დასტად, ნელა ტრიალებს. მიტანისას სართული ანათებს და ბარათზე თავისუფალი ბინები ჩანს, დაჭერისას ამოიწევს და იხსნება `Floor3D`-ში (დრეგით 360°, „ზემოდან“, ბინა drawer-ში). Esc ერთი დონით უკან ბრუნდება.
- **ხელები** (`assistant/HoldingHands.tsx`): მფლობელის წესით თავისუფალი თითი პლანშეტზე არ დადის. ორი ხელი (Kling-ის რენდერი) პლანშეტს გვერდებზე იჭერს, კურსორი ჩვეულებრივია; ეკრანის მარცხენა ნახევარზე დაჭერისას მარცხენა ხელის ცერი აჭერს, მარჯვენაზე მარჯვენისა, და დაჭერის ადგილას ტალღა ჩნდება. ტელეფონზე ხელები არაა, მხოლოდ ტალღა.
- **სართულის გეგმა და ვირტუალური ტური უჯრაში** (`AssistantFloorDrawer.tsx`): გეგმა `floor-plan-assistant.jpg` (Kling Image 4.0, ავეჯით; კედლები იგივე ადგილზეა, ამიტომ ბინების დასაჭერი არეები ემთხვევა). ბინის ხედს მეოთხე ჩანართი Tour და ღილაკი „Virtual tour“ აქვს, ბინის პროფილის `VirtualTour`.
- **მზე მთელ საიტზე** (`lib/sunClock.ts`, `ui/SunDial.tsx`): ერთი დრო ყველა ვიზუალურ ხედზე (მთავარი რუკა, მზის კვლევა, ბლოკის 3D, ბინის სცენა, პლანშეტი), `localStorage`-ში ინახება (`seu-sun`). რუკებზე მზის შუქი და ჩრდილი იცვლება, სურათებზე ჯერ CSS ფერის გრადაციაა (`.sun-img`, `.sun-tint`, `.sun-glow`, ღამით ფანჯრებში შუქი).

### მნიშვნელოვანი საქაღალდეები
- `src/app/`: მარშრუტები. `(site)` ჯგუფი საიტისთვისაა, `assistant` ასისტენტისთვის.
- `src/screens/`: გვერდების კომპონენტები.
- `src/components/`: კომპონენტები.
- `src/data/`: ყველა მონაცემი, მათ შორის სანიმუშო ინვენტარი.
- `src/lib/`: i18n, მზის გამოთვლა, intro.
- `public/images`, `public/tour`, `public/assistant`, `public/media`, `public/brand`: მედია.
- `media/`: Kling-ის შემავალი ფაილები და კადრები (`raw.githubusercontent.com`-იდან იკითხება) და `job.json`.
- `docs/`: აუდიტი, ასისტენტის დოკუმენტაცია, ანიმაციის გეგმა, დიზაინის ეკრანები, Kling-ის კადრები.
- `scripts/`: `copy-maplibre-worker.mjs`, `fetch-voice.mjs`, `media.py`.

### ბოლო commit-ები (ახლიდან ძველისკენ)
- `5298dc6` Floor explorer: 3D tab — cutaway zooms in, slab turns 360° by drag, flats picked on it
- `1dc56c7` Sun study as one day slider; maquette stages on Mariam's screen; sun button reachable
- `b549cb1` Tour colour bar: room between the Walls/Floor switch and the swatches
- `7f78c78` Tour: floor finishes for the parquet rooms, larger colour swatches
- `5285a56` Virtual tour opens in a large window instead of browser full screen
- `4a2b65b` Green buttons, copper as helper; "გადაწიე"; assistant phone fixes
- `b217f0d` Assistant top bar: larger language switch, readable selection
- `09fc8bc` Phone pass: phone, email and similar-apartments links are full-size tap targets
- `e350bcf` Presentation: a card version for phones, and a clean PDF
- `60650cd` Navy and bright green: new palette across the site
- `44742b7` Hero search bar, whole ring dots, clean hovers, visual search filter at the bottom
- `a0a4584` Phone pass over every page: titles fit, call button steps aside, presentation preview
- `bd2827c` Block close-ups with sky; real apartment plans; quieter scroll
- `913eeb3` Apartment search, Airbnb style: one search pill, quick filters, a filters panel
- `288734f` Apartment stage: one switcher, 3D / 2D / Plan / Tour
- `0157f28` Apartment profile: virtual tour tab (Matterport-style, Kling media)
- `e3f0aca` Georgian is the default language; English moves to /en/; Green Yard at Politkovskaya 32
- `71e01a8` Remove prices from the whole site and the assistant
- `d15efab` Virtual assistant, stage 1: walk into the showroom, Mariam, models, live map
- `42616b3` Entrance gate at /: virtual assistant (coming soon) beside the website on a live map
- `2484fcf` Add Next.js app with 3D Tbilisi hero map prototype
- `fc0814c` Add audit of current seudevelopment.ge site (პირველი commit, 2026-10-04)

სულ 123 commit-ია. სრული სია: `git log` ან GitHub-ის commits გვერდი.

---

## 3. გადაწყვეტილებები და მიზეზები

### მფლობელის მუდმივი წესები (სავალდებულო)
- **ფასი არსად.** საიტზეც და ასისტენტშიც ფასი არ ჩანს; ფასს გაყიდვების ოფისში პირადად ასახელებენ. ფასის კითხვა ზარის ფორმით მთავრდება.
- **ეს პრეზენტაციაა.** რეალური მონაცემი არ არის: ინვენტარი სანიმუშოა (იხ. მე-6 სექცია).
- **ქართული ნაგულისხმევი ენაა** (`e3f0aca`). ინგლისური `/en/`-ის ქვეშაა. მომხმარებელს ქართულად ვპასუხობთ.
- **Green Yard-ის მისამართია ანა პოლიტკოვსკაიას 32.**
- **ბევრი თეთრი სივრცე**, მშვიდი გვერდები.
- **ბარათებზე და სურათებზე მრგვალი ↗ ღილაკები არ იყოს.** საკმარისია hover. თუ დამატებითი მინიშნება საჭიროა, ჩვეულებრივი chevron და არა წრეში ჩასმული ხატულა (`CLAUDE.md`).
- **ორი ერთნაირი ღილაკი გვერდიგვერდ არასდროს.** ერთი primary (შევსებული), დანარჩენი outline ან ტექსტური ბმული (`CLAUDE.md`).
- **მარიამის შინაარსი არ იცვლება:** ერთი და იგივე პერსონაა ყველა კადრში. მისი გვერდი navy გახდა, ღილაკები და ლეიბლები მორგებულია. იხ. `docs/assistant.md`, „The consultant must never change“.
- **ინტერპრეტაციული ვიზუალური სამუშაოს წინ ჯერ მკითხე** („ჯერ მკითხე“). როცა მიმართულება გაურკვეველია, დაუსვით შეკითხვა ვარიანტებით.
- **Kling-ის ხარჯი:** ჯერ ბალანსი, მერე ეტაპობრივი ხარჯვა და ყოველი ეტაპის შედეგის ჩვენება.
- **შესაბამისი skill-ების გამოყენება** (UX audit, ux-writing, motion და სხვა).
- **Git:** მუშაობა და push მხოლოდ `claude/affectionate-johnson-qoask3`-ზე, PR-ის გარეშე. ყოველი ცვლილების შემდეგ შემოწმდეს, რომ GitHub Pages-ის deploy წარმატებით დასრულდა.

### დიზაინის გადაწყვეტილებები
- **პალიტრა (`60650cd`, 2026-10-20):** მთელი საიტი navy და კაშკაშა მწვანეა. ყველა primary ღილაკი (`.btn-primary`, `.btn-copper`, `.btn-go`) მწვანეა თეთრი ტექსტით. სპილენძისფერი (`--seu-accent`) მხოლოდ დამხმარე დეტალებისთვისაა. მიზეზი: მომხმარებლის მოთხოვნა და ორიგინალი ბრენდის მწვანე `#2ecc71`.
- **ტიპოგრაფია:**
  - ქართული ტექსტი Helvetica Neue LT GEO 45 Light-ითაა, ქართულ ტექსტზე uppercase არ გამოიყენება და tracking ნორმალურია (`5fad339`, `fdcc524`).
  - ტექსტის მინიმალური ზომა 12–14px-ია, tap target-ები 44px.
- **ERA estate სტილი:** მოძრაობა რუკაზე, scroll-სცენები, SEU-ს ბრენდის ჩარჩოს ხაზები სექციების ფონზე. ზოგიერთი „ხმაურიანი“ ეფექტი (სპილენძის orb, arch reveal, სათაურების orbit) მოგვიანებით ამოვიღეთ (`88025db`, `44156aa`), რადგან სჯობდა მშვიდი გვერდები.
- **ძიება Airbnb-ის სტილშია:** ერთი pill და ფილტრების პანელი, რადგან ეს ყველაზე ნაცნობი პატერნია.
- **ვირტუალური ტური** დიდ ცენტრალურ ფანჯარაში იხსნება (`Sheet side="center"`) და არა ბრაუზერის full screen-ში, Google Maps-ის მაგალითის მიხედვით (`5285a56`).
- **ტურის ფერები:** კედლების და იატაკის გადამრთველი. პარკეტის ფერები მხოლოდ იმ ოთახებშია, სადაც პარკეტია (hall, living, bed2). დანარჩენში ჩანს შენიშვნა „ამ ოთახში პარკეტი არ არის“.
- **მზის კვლევა** მოდელად იყენებს ამინდის აპის ერთ სლაიდერს: ნაკლები კონტროლია ეკრანზე, დეტალები პარამეტრებშია.
- **3D სართული (`Floor3D`):** მომხმარებელმა აირჩია ვარიანტი „Kling ვიდეო + ბრუნვის კადრები“. Kling-ის ბალანსი ამოიწურა (36 კრედიტი დარჩა), ამიტომ:
  - ჩაზუმვა ვიდეოს ნაცვლად GSAP ანიმაციით გაკეთდა იმავე Kling-ის cutaway სურათზე.
  - ბრუნვა ვიდეოს კადრების ნაცვლად ნამდვილი CSS 3D ფილაა, რომელზეც Kling-ის cutaway გეგმის ბადეზე perspective-ით დასწორდა.
  - მიზეზი: ბინის საზღვრები ზუსტად ემთხვევა ყველა კუთხიდან, დამატებითი კრედიტი არ იხარჯება, ფაილიც მსუბუქია.
  - Kling ვიდეოს დამატება შესაძლებელია ბალანსის შევსების შემდეგ (იხ. მე-5 სექცია).
- **მარიამის კადრები** მხოლოდ `gemini-3-pro-image` image-to-image-ით კეთდება, სრული სიმაღლის reference-ით. Kling-ის Element-მა (`kling-image-v3_0_omni`) ერთხელ სხვა ადამიანი დახატა.
- **ხმა მარიამისთვის:** მისალმება ElevenLabs „Sienna“ Higgsfield-ის გავლით (ვიდეოში ტუჩები მას მიჰყვება; deploy-ზე ჩამოიტვირთება, რადგან ხმის CDN dev კონტეინერიდან მიუწვდომელია). დანარჩენი ფრაზები და ჩატის მზა პასუხები Microsoft-ის ქართული ხმაა „Eka“ (`ka-GE-EkaNeural`, უფასო, `edge-tts`), ფაილები `public/assistant/voice/`-შია.
- **AI ჩატი** დიზაინშია გათვალისწინებული, მაგრამ ჩართული არ არის (stage 2): GitHub Pages-ზე სერვერი არ არის. ახლა კითხვებს შაბლონები პასუხობს.

---

## 4. ტექნიკური დეტალები

### არქიტექტურა
- **სტატიკური export.** `basePath` მოდის `NEXT_PUBLIC_BASE_PATH`-იდან. ყველა სურათის/მედიის გზა გადის `withBase()`-ზე (`src/data/projects.ts`), ასე რომ GitHub Pages-ის ქვე-გზაზეც მუშაობს.
- **i18n (`src/lib/i18n.ts`, `useLang.ts`):**
  - ენა გზიდან განისაზღვრება: `/en/...` ინგლისურია, სხვა ყველაფერი ქართული.
  - ტექსტი წყვილებად წერია: `t("Projects", "პროექტები")`.
  - ბმულები `useHref()`-ით იქმნება.
  - თითოეულ ინგლისურ გვერდს თავისი ფაილი აქვს `src/app/(site)/en/...`-ში.
- **მოძრაობა:** GSAP, Lenis, `ScrollFX`, `PageTransition`, `Preloader` (ლოგოს ფილმი). `prefers-reduced-motion` ყველგან გათვალისწინებულია.
- **რუკები:** MapLibre GL, OpenFreeMap tiles, OSM-ის კოორდინატები. Hero და Gate რუკები, მზის კვლევის 3D რუკაც.

### მონაცემები (`src/data/`)
- **`projects.ts`:**
  - SEU Varketili: მიმდინარე, 12 სართული. Varketili II და III: მალე იწყება.
  - SEU Green Yard: დასრულებული 2019-ში, საბურთალო, 19 სართული, პოლიტკოვსკაიას 32.
  - SEU Vasilisko: დასრულებული, 12 სართული.
  - ასევე: ახლომდებარე ობიექტები (მეტრო, მოლები, პარკი), `statusIn`, `withBase`.
- **`inventory.ts`:**
  - ვარკეთილის ბლოკები: v2 (20 სართ.), v3 (10, ჩაბარებული 2023), v4 (12), v6 (16), v7 (11).
  - **სანიმუშო ინვენტარი:** ყოველ სართულზე (მე-2 სართულიდან) 7 ბინაა, slot 0–6. ბინის ID: `varketili-<block>-<number>`, ნომერი `სართული×100 + slot + 1`.
  - სტატუსი (available/reserved/sold) დეტერმინისტული PRNG-ით გენერირდება, ამიტომ ყოველი build ერთნაირ შედეგს იძლევა.
  - ფართობები 43.6–116.2 მ², ოთახები და ხედები slot-ის მიხედვით.
- **`floorplan.ts`:**
  - `PLAN = /images/floor-plan.jpg` (2400×1200, navy).
  - `UNIT_SHAPES`: 7 ბინის მოხაზულობა პროცენტებში (4 ჩრდილოეთით ჰუალინგისკენ, 3 სამხრეთით თბილისის ზღვისკენ) და `centre()`.
  - იგივე კოორდინატები მუშაობს 3D ფილაზეც.
- **`tour.ts`:** ტურის 6 ადგილი, გადასვლის კლიპები, `WALL_COLOURS`, `FLOOR_FINISHES`, კედლის/იატაკის ნიღბები (`public/tour/*-walls.png`, `*-floor.png`).
- **`assistant.ts`, `chat.ts`, `voice.json`:** ასისტენტის სცენები, `FACADES` (სართულის ზოლები მაკეტზე), `LINES`, ჩატის `templateEngine` და `ChatEngine` ინტერფეისი მომავალი AI-სთვის.
- **`news.ts`, `partners.ts`:** სიახლეები და პარტნიორები.

### მთავარი კომპონენტები
- `ui/Sheet.tsx`: საერთო drawer/sheet. `side="center"` დიდი ფანჯარაა, გარშემო margin-ით და მომრგვალებული კუთხეებით.
- `ui/Icon.tsx`: lucide-ის path-ები სახელით (`name: IconName`).
- `ui/ApartmentCard.tsx`, `ui/Button.tsx`, `ui/Select.tsx`, `ui/RequestCallModal.tsx`, `ui/SunButton.tsx`.
- `project/FloorExplorer.tsx`: ტაბები `"plan" | "3d" | "grid"`, სართულის ცვლა GSAP-ით და „counter drum“ ციფრით, `statusFill`, ბლოკების მინი-გეგმა (`FOOTPRINTS`).
- **`project/Floor3D.tsx` (ახალი):**
  - **Assets:**
    - `public/images/floor-cutaway.jpg`: Kling/Gemini-ის cutaway ზემოდან, სახურავის გარეშე.
    - `public/images/floor-3d.webp`: იგივე სურათი, perspective-ით დასწორებული `floor-plan.jpg`-ის ბადეზე, ნიღბიანი (2000×1000, alpha).
  - **Intro:** ფოტო 1.12-ჯერ ჩაიზუმება, მერე ფილა იმავე ადგილას ჩნდება (გამოთვლილია stage-ის ზომიდან) და იხრება `rest()` ხედზე: დაახლოებით a −24°, t 54°.
  - **მოძრაობა:**
    - drag ატრიალებს (inertia-ით). მაუსის ვერტიკალური drag ცვლის დახრას 0–68° ფარგლებში. touch-ზე ვერტიკალური მოძრაობა გვერდის სქროლისთვის რჩება (`touch-action: pan-y`).
    - ისრები ატრიალებს და ხრის. „საწყისი ხედი“ აბრუნებს საწყის ხედზე.
    - idle მდგომარეობაში ნელა თავისით ბრუნავს, hover-ზე ჩერდება.
  - **ბინები:** SVG პოლიგონები სტატუსის ფერით. ნომრის ლეიბლები ყოველთვის კამერისკენაა მიბრუნებული (`--a`/`--t` CSS ცვლადები). ბმული ხსნის `/apartments/<id>/`-ს. გაყიდული არ იხსნება.
  - **კოშკი ფილის ქვეშ:** 4 CSS გვერდი გრადიენტით, რომელიც ქვემოთ ქრება.
  - **მობილური:** 4:3 stage, დესკტოპზე 2000:1116.
- `project/SunStudy.tsx`: MapLibre 3D, `src/lib/sun.ts`-ით, ერთი დღის სლაიდერით.
- `apartment/VirtualTour.tsx`: Matterport-ის მსგავსი ტური (Kling კლიპები, კედლის და იატაკის ფერები).

### დიზაინის ტოკენები (`src/app/globals.css`, `:root`)
- **Navy:** `--seu-ink #0b1017`, `--seu-bg #111923`, `--seu-bg-deep #0e141b`, `--seu-surface #19222e`.
- **ქაღალდი:** `--seu-paper` / `--seu-cream` `#f6f1e8`, `--seu-sand #ebe2d3`.
- **მწვანე (action):** `--seu-go #2ecc71`, `--seu-go-hover #25b864`, `--seu-go-ink #fff`.
- **სპილენძი (დამხმარე):** `--seu-accent #a8541f`, `--seu-accent-hover #b45a22`, `--accent-ink #e39a62`.
- **სტატუსები:** `--seu-available #0b7a4f`, `--seu-reserved #0f6f86`, `--seu-sold #a3173f`.
- **ტონები:** `--fg`, `--on-fg` (outline ღილაკის hover-ზე შევსების ტექსტი), `--muted`, `--line`, glass ცვლადები. ღია და მუქი ტონი `data-tone`/`tone-dark`-ით იცვლება.
- **ზომები:** `--gutter clamp(20px,5vw,96px)`, `--section-y`, `--radius 10px`, `--ctl-sm/md/lg 40/48/56px`.
- **Easing:** `--ease-out`, `--ease-in-out`, `--ease-in`.
- **ფონტები:** `--font-sans` (Urbanist → Helvetica Neue LT GEO → Noto Sans Georgian), `--font-display` (Sofia Sans Semi Condensed → …).

### ინტეგრაციები
- **GitHub Pages + Actions:** deploy და მედიის job.
- **Kling AI (MCP):**
  - სურათები და ვიდეოები. შემავალი ფაილი უნდა იყოს commit-ებული PNG/JPG-ის `raw.githubusercontent.com` URL (webp არ მიიღება).
  - მოდელები: image_to_video `kling-video-v4_0` (first/tail/keyframes, 3–30 წმ), `v2_6` (tail მხოლოდ 1080p-ზე), `v3_0_turbo`. სურათისთვის Gemini 3 Pro Image.
  - მარიამის Element: `323255375657562`.
  - ნიღბის მეთოდი: ასლზე ზედაპირის მაგენტით გადაღებვა, მერე ნიღბის ამოჭრა (`docs/assistant.md`).
- **Higgsfield:** ElevenLabs-ის ხმა.
- **YouTube:** პროექტის ვიდეოები (`videoId`).
- **OpenFreeMap / OSM:** რუკები.
- **Cloudflare Worker + Anthropic (AI ჩატისთვის):** მხოლოდ დაგეგმილია, არ არის აწყობილი.

---

## 5. რა დარჩა და ცნობილი პრობლემები

### დაუსრულებელი
- **Kling-ის ჩაზუმვის ვიდეო 3D სართულისთვის:** ბლოკის ფოტოდან (მაგ. `closeup-v2`) cutaway-მდე, first/tail frame-ით.
  - Kling-ზე დარჩა დაახლოებით 36 კრედიტი, რაც სავარაუდოდ არ ეყოფა. ბალანსის შევსებამდე არ დაიწყოთ და ჯერ მომხმარებელს ჰკითხეთ.
  - ახლა ჩაზუმვა GSAP-ით კეთდება. ვიდეოს მიღების შემდეგ ის `Floor3D`-ის intro-ში უნდა ჩაჯდეს.
- **მომხმარებლის ზოგადი მოთხოვნა** „გატესტე საიტი, გამოასწორე ვიზუალური ბაგები, ცუდი flow, UI/UX, საიტის ცუდი ქცევა / გააგრძელე“: მუდმივად ღიაა. ტელეფონზე მთელი საიტის ბოლო გავლა: commit-ები `a0a4584` (2026-10-18) და `09fc8bc` (2026-10-20). მას შემდეგ მხოლოდ ცალკეული ეკრანები შემოწმდა.
- **AI ჩატი (stage 2):** `ChatEngine.reply` → Cloudflare Worker `POST /chat`. აწყობილი არ არის.
- **ინვენტარი სანიმუშოა:** გაშვებამდე საჭიროა დეველოპერის რეალური feed. ეს კონცეფციის ფარგლებს სცდება.

### ცნობილი პრობლემები / შეზღუდვები
- **3D სართული ერთი გეგმისთვისაა** (`floor-plan.jpg` და Kling-ის cutaway). ყველა ბლოკი და სართული ერთ ფილას აჩვენებს, იცვლება მხოლოდ ბინის ნომრები და სტატუსები. ეს შეესაბამება იმას, რომ `UNIT_SHAPES` ერთია.
- **3D-ში touch drag რეალურ ტელეფონზე არ შემოწმებულა.** შემოწმდა მხოლოდ Playwright-ის მაუსით, 390px viewport-ზე.
- **მზის მიმართულების ღილაკი სართულის მკვლევარში მხოლოდ „გეგმის“ ტაბზე ჩანს.** 3D და ცხრილის ტაბზე ღილაკი ჩართვადია, მაგრამ არაფერს აჩვენებს.
- **ESLint `@next/next/no-img-element` warning-ები:** შეგნებულადაა (სტატიკური export, `images.unoptimized`). error-ები 0-ია.
- **`AGENTS.md`-ის ბლოკს `next dev` თვითონ ქმნის ხელახლა.** მისი წაშლა არ ღირს.
- **Dev კონტეინერი:** ლოკალური `serve` 2 საათის ლიმიტზე ჩერდება და ხელახლა უნდა გაეშვას. სისტემური `python3`-ის Pillow გატეხილია, გამოიყენეთ `/usr/local/bin/python3.13`. shell-ში `sleep` დაბლოკილია.
- **ხმის CDN dev კონტეინერიდან მიუწვდომელია.** ხმასთან დაკავშირებული სამუშაო GitHub Actions-ზე უნდა გაეშვას (`media/job.json`).

### ღია კითხვები მომხმარებლისთვის
- 3D სართულისთვის Kling-ის ჩაზუმვის ვიდეოს დამატება ბალანსის შევსების შემდეგ: მომხმარებელს ვკითხე, პასუხი ჯერ არ არის.
- სხვა ღია კითხვა: უცნობია.

---

## 6. ტერმინები და ბიზნეს-ლოგიკა
- **SEU Development:** თბილისელი დეველოპერი (seudevelopment.ge), 2014 წლიდან.
- **პროექტი → ბლოკი → სართული → ბინა:** ძიების და ვიზუალური ძიების იერარქია.
- **ბლოკების ID:** v2, v3, v4, v6, v7. ქართულად „ბლოკი N“, ინგლისურად „Block N“.
- **ბინის სტატუსი:** `available` (ხელმისაწვდომი), `reserved` (დაჯავშნილი), `sold` (გაყიდული). გაყიდული ჩანს, მაგრამ არ იხსნება (ბოქლომი). დაჯავშნილს პროფილზე ეწერება, რომ დაჯავშნილია.
- **პროექტის სტატუსი:** `ongoing` (მიმდინარე), `upcoming` (მალე იწყება), `finished` (დასრულებული). მარიამის მაკეტებზე: დასრულებული მწვანე წერტილით, მიმდინარე ნარინჯისფრით.
- **ბლოკის სტატუსი:** `delivered` (ჩაბარებული) ან `under_construction`, ჩაბარების ვადით (მაგ. Q2 2026).
- **Slot 0–6:** ბინის ადგილი სართულზე. 0–3 ჩრდილოეთ მხარესაა (ჰუალინგის პარკი და ქალაქი), 4–6 სამხრეთით (თბილისის ზღვა). 1 და 5 ეზოს უყურებს, 6 მთებსაც. მე-9 სართულიდან ყველა ბინას პანორამა აქვს.
- **ფართობები:** total (სრული), living (საცხოვრებელი), open (აივანი / ღია). ოთახების ტიპები: living, kitchen, bedroom, bathroom, wc, hall, balcony, storage.
- **ფასი:** არსად არ ჩანს. ფასი მხოლოდ პირადად იცის მენეჯერმა. ყოველი „ფასის“ მოთხოვნა ზარის მოთხოვნის ფორმით მთავრდება.
- **Gate:** `/` შესასვლელი, რომელიც ასისტენტისა და საიტის არჩევანს იძლევა.
- **მარიამი:** ვირტუალური კონსულტანტი გაყიდვების ოფისში (showroom), მაკეტებით: ვარკეთილი, Green Yard, Vasilisko. დასრულებულ პროექტებზე პრეზენტაციის ფილმს აჩვენებს, ვარკეთილზე სართულს და ბინებს.
- **მზის კვლევა (Sun study):** მზის პოზიცია და ჩრდილები ბინისთვის ან ბლოკისთვის, დღისა და თარიღის მიხედვით.
- **ვირტუალური ტური:** ერთი სანიმუშო ბინის Matterport-ის მსგავსი ტური, ფერების არჩევით.
- **ERA estate:** ვიზუალური reference (era.estate), რომლის სულისკვეთებაც გამოიყენება. ეს მისი ასლი არ არის.
