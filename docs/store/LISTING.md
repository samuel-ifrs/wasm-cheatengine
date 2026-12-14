# Chrome Web Store listing

Material to fill in the Developer Dashboard. Copy each block into the matching field.

## Package

Upload `dist/wasm-cheat-engine-<version>.zip` (`npm run build`). The name and the short description come from `_locales/*/messages.json` (12 languages), so the store shows them in each user's language.

## Store listing

- **Category:** Developer Tools
- **Language:** English (default). Add Portuguese (Brazil), Romanian and Hindi with the descriptions below.
- **Store icon (128×128):** `docs/store/store-icon-128.png` (96×96 artwork with 16px transparent padding, as the store guidelines ask)
- **Screenshots (1280×800):** `docs/store/screenshot-1.png`, `docs/store/screenshot-2.png` (English), `docs/store/screenshot-1-pt.png`, `docs/store/screenshot-2-pt.png` (Portuguese), `docs/store/screenshot-1-ro.png`, `docs/store/screenshot-2-ro.png` (Romanian) and `docs/store/screenshot-1-hi.png`, `docs/store/screenshot-2-hi.png` (Hindi)
- **Marquee (1400×560):** `docs/store/marquee-1400x560.png`
- **Small promo tile (440×280):** `docs/store/promo-small-440x280.png`
- **Official URL:** https://devsa.com.br (after verifying the domain in Google Search Console)
- **Homepage URL:** https://wce.devsa.com.br/
- **Support URL:** https://github.com/samuel-ifrs/wasm-cheatengine/issues

### Description (English)

```
A Cheat Engine for WebAssembly games, right inside Chrome.

Many browser games are compiled to WebAssembly (Emscripten, Unity WebGL, Godot, Rust, ports of classic games). Their whole state, like health, gold, ammo and position, lives in a single block of WebAssembly memory. Wasm Cheat Engine lets you scan that memory, narrow down the results, then edit or freeze the values, all from a side panel next to the game.

FEATURES
• Finds the WebAssembly memory of the page, its iframes and its Web Workers automatically
• 10 numeric types (Int8 to UInt64, Float, Double) and text search (UTF-8 / UTF-16)
• "All numeric types" and "All types" scans that search every type at once
• First scan: exact value, bigger, smaller, between or unknown initial value
• Next scans: increased, decreased, increased/decreased by, changed, unchanged and more
• Undo, cancel and a progress bar; scans run in chunks so the game keeps running
• Address table: edit values and freeze them with a per-entry timer (or every frame)
• Pointer scan like Cheat Engine's: find pointer paths from the static region of the wasm module, then rescan after restarting the game to keep only stable paths
• Hex memory viewer
• Tables saved per site, with JSON export and import
• Available in 12 languages

GAMES IN WEB WORKERS
More and more web games run their engine inside a Web Worker, where browser extensions normally can't reach. Wasm Cheat Engine injects itself into the game's workers automatically, with nothing specific to any game, so it also works on games other tools can't even see. Freezes and scans run inside the worker, on the game's own thread.

PRIVACY
Everything happens locally in your browser. The extension collects no data, makes no network requests and loads no remote code. Open source (MIT): https://github.com/samuel-ifrs/wasm-cheatengine

CREDITS
Inspired by Cheat Engine (https://www.cheatengine.org/), the classic memory scanner by Eric Heijnen ("Dark Byte"). Wasm Cheat Engine is an independent project, not affiliated with or endorsed by Cheat Engine.

Use it in single-player games or in your own projects. Changing memory in online games may break the game's terms of service.
```

### Descrição (Português)

```
Um Cheat Engine para jogos WebAssembly, direto no Chrome.

Muitos jogos de navegador são compilados para WebAssembly (Emscripten, Unity WebGL, Godot, Rust, ports de jogos clássicos). Todo o estado do jogo, como vida, ouro, munição e posição, fica num único bloco de memória WebAssembly. A Wasm Cheat Engine permite buscar valores nessa memória, refinar os resultados e depois editar ou congelar os valores, tudo num painel lateral ao lado do jogo.

FUNCIONALIDADES
• Acha a memória WebAssembly da página, dos iframes e dos Web Workers automaticamente
• 10 tipos numéricos (Int8 a UInt64, Float, Double) e busca de texto (UTF-8 / UTF-16)
• Buscas em "Todos os tipos numéricos" e "Todos os tipos" de uma vez
• Primeira busca: valor exato, maior, menor, entre ou valor inicial desconhecido
• Próximas buscas: aumentou, diminuiu, aumentou/diminuiu em, mudou, não mudou e mais
• Desfazer, cancelar e barra de progresso; a busca roda em blocos e o jogo não trava
• Tabela de endereços: edite valores e congele com intervalo por linha (ou a cada frame)
• Busca de ponteiros igual à do Cheat Engine: acha caminhos de ponteiros a partir da região estática do módulo wasm e faz rescan depois de reiniciar o jogo para sobrar só os caminhos estáveis
• Visualizador hex da memória
• Tabelas salvas por site, com exportação e importação em JSON
• Disponível em 12 idiomas

JOGOS EM WEB WORKERS
Cada vez mais jogos web rodam o motor dentro de um Web Worker, onde extensões normalmente não alcançam. A Wasm Cheat Engine se injeta sozinha nos workers do jogo, sem nada específico de um jogo, então funciona até em jogos que outras ferramentas nem enxergam. Freeze e busca rodam dentro do worker, na mesma thread do jogo.

PRIVACIDADE
Tudo acontece localmente no navegador. A extensão não coleta dados, não faz requisições de rede e não carrega código remoto. Código aberto (MIT): https://github.com/samuel-ifrs/wasm-cheatengine

CRÉDITOS
Inspirado no Cheat Engine (https://www.cheatengine.org/), o clássico scanner de memória de Eric Heijnen ("Dark Byte"). A Wasm Cheat Engine é um projeto independente, sem afiliação nem endosso do Cheat Engine.

Use em jogos single-player ou nos teus próprios projetos. Alterar memória em jogos online pode violar os termos de uso do jogo.
```

### Descriere (Română)

```
Un Cheat Engine pentru jocuri WebAssembly, direct în Chrome.

Multe jocuri din browser sunt compilate în WebAssembly (Emscripten, Unity WebGL, Godot, Rust, porturi ale jocurilor clasice). Întreaga lor stare, cum ar fi viața, aurul, muniția și poziția, se află într-un singur bloc de memorie WebAssembly. Wasm Cheat Engine îți permite să cauți în această memorie, să restrângi rezultatele și apoi să editezi sau să îngheți valorile, totul dintr-un panou lateral de lângă joc.

FUNCȚIONALITĂȚI
• Găsește automat memoria WebAssembly a paginii, a iframe-urilor și a Web Workers
• 10 tipuri numerice (de la Int8 la UInt64, Float, Double) și căutare de text (UTF-8 / UTF-16)
• Căutări „Toate tipurile numerice” și „Toate tipurile”, care caută în toate tipurile deodată
• Prima căutare: valoare exactă, mai mare, mai mică, între sau valoare inițială necunoscută
• Căutările următoare: a crescut, a scăzut, a crescut/a scăzut cu, s-a schimbat, neschimbată și altele
• Anulare, renunțare și bară de progres; căutările rulează pe bucăți, așa că jocul nu se blochează
• Tabel de adrese: editează valori și îngheață-le cu un temporizator pe fiecare rând (sau la fiecare cadru)
• Scanare de pointeri ca în Cheat Engine: găsește căi de pointeri din regiunea statică a modulului wasm, apoi rescanează după repornirea jocului ca să rămână doar căile stabile
• Vizualizator hex al memoriei
• Tabele salvate pentru fiecare site, cu export și import JSON
• Disponibilă în 12 limbi

JOCURI ÎN WEB WORKERS
Tot mai multe jocuri web își rulează motorul într-un Web Worker, unde extensiile de browser de obicei nu ajung. Wasm Cheat Engine se injectează singură în workerii jocului, fără nimic specific vreunui joc, așa că funcționează și în jocuri pe care alte unelte nici nu le văd. Înghețările și căutările rulează în worker, pe firul de execuție al jocului.

CONFIDENȚIALITATE
Totul se întâmplă local, în browser. Extensia nu colectează date, nu face cereri în rețea și nu încarcă cod de la distanță. Open source (MIT): https://github.com/samuel-ifrs/wasm-cheatengine

MULȚUMIRI
Inspirată de Cheat Engine (https://www.cheatengine.org/), clasicul scanner de memorie creat de Eric Heijnen („Dark Byte”). Wasm Cheat Engine este un proiect independent, neafiliat cu Cheat Engine și neaprobat de acesta.

Folosește-o în jocuri single-player sau în propriile proiecte. Modificarea memoriei în jocurile online poate încălca termenii de utilizare ai jocului.
```

### विवरण (हिन्दी)

```
WebAssembly गेम्स के लिए एक Cheat Engine, सीधे Chrome के अंदर।

कई ब्राउज़र गेम्स WebAssembly में कंपाइल किए जाते हैं (Emscripten, Unity WebGL, Godot, Rust, क्लासिक गेम्स के पोर्ट)। उनकी पूरी स्थिति, जैसे हेल्थ, गोल्ड, गोला-बारूद और पोज़िशन, WebAssembly मेमोरी के एक ही ब्लॉक में रहती है। Wasm Cheat Engine से आप उस मेमोरी को स्कैन कर सकते हैं, नतीजों को छाँट सकते हैं, और फिर मानों को बदल या फ़्रीज़ कर सकते हैं, यह सब गेम के बगल में खुलने वाले साइड पैनल से।

सुविधाएँ
• पेज, उसके iframes और उसके Web Workers की WebAssembly मेमोरी अपने-आप ढूँढता है
• 10 संख्यात्मक प्रकार (Int8 से UInt64, Float, Double) और टेक्स्ट खोज (UTF-8 / UTF-16)
• "सभी संख्यात्मक प्रकार" और "सभी प्रकार" स्कैन, जो एक साथ हर प्रकार में खोजते हैं
• पहला स्कैन: सटीक मान, इससे बड़ा, इससे छोटा, इनके बीच या अज्ञात शुरुआती मान
• अगले स्कैन: बढ़ा, घटा, इतना बढ़ा/घटा, बदला, नहीं बदला और भी बहुत कुछ
• पूर्ववत करें, रद्द करें और प्रोग्रेस बार; स्कैन हिस्सों में चलते हैं ताकि गेम चलता रहे
• एड्रेस तालिका: मान बदलें और हर एंट्री के अपने टाइमर (या हर फ़्रेम) के साथ उन्हें फ़्रीज़ करें
• Cheat Engine जैसा पॉइंटर स्कैन: wasm मॉड्यूल के स्टैटिक क्षेत्र से पॉइंटर पाथ ढूँढें, फिर गेम दोबारा शुरू करने के बाद फिर से स्कैन करें ताकि सिर्फ़ स्थिर पाथ बचें
• Hex मेमोरी व्यूअर
• हर साइट के लिए तालिकाएँ सेव होती हैं, JSON एक्सपोर्ट और इम्पोर्ट के साथ
• 12 भाषाओं में उपलब्ध

Web Workers में गेम्स
ज़्यादा से ज़्यादा वेब गेम्स अपना इंजन एक Web Worker के अंदर चलाते हैं, जहाँ ब्राउज़र एक्सटेंशन आम तौर पर नहीं पहुँच पाते। Wasm Cheat Engine गेम के workers में अपने-आप इंजेक्ट हो जाता है, किसी भी गेम के लिए अलग से कुछ किए बिना, इसलिए यह उन गेम्स पर भी काम करता है जिन्हें दूसरे टूल देख भी नहीं पाते। फ़्रीज़ और स्कैन worker के अंदर, गेम की अपनी थ्रेड पर चलते हैं।

गोपनीयता
सब कुछ आपके ब्राउज़र में लोकल रूप से होता है। एक्सटेंशन कोई डेटा इकट्ठा नहीं करता, कोई नेटवर्क अनुरोध नहीं करता और कोई रिमोट कोड लोड नहीं करता। ओपन सोर्स (MIT): https://github.com/samuel-ifrs/wasm-cheatengine

श्रेय
Cheat Engine (https://www.cheatengine.org/) से प्रेरित, जो Eric Heijnen ("Dark Byte") का बनाया हुआ क्लासिक मेमोरी स्कैनर है। Wasm Cheat Engine एक स्वतंत्र प्रोजेक्ट है, जो Cheat Engine से संबद्ध या उसके द्वारा समर्थित नहीं है।

इसे सिंगल-प्लेयर गेम्स या अपने ख़ुद के प्रोजेक्ट्स में इस्तेमाल करें। ऑनलाइन गेम्स में मेमोरी बदलना गेम की सेवा शर्तों का उल्लंघन हो सकता है।
```

## Privacy practices

### Single purpose

```
Lets the user scan, edit and freeze values in the WebAssembly memory of the web page they are on (a memory scanner / "cheat engine" for WebAssembly games), from a side panel.
```

### Permission justifications

**sidePanel**
```
The whole user interface (scan controls, results, address table, pointer scan and memory viewer) is a side panel that stays open next to the game while the user plays.
```

**storage**
```
Saves the user's address tables and pointer scan results per site, locally, so they survive page reloads and browser restarts.
```

**webNavigation**
```
Lists the frames of the current tab (webNavigation.getAllFrames) to find WebAssembly memories inside iframes, such as games embedded on itch.io, and detects page reloads to reset the scan state.
```

**Host permission (content scripts on all URLs)**
```
WebAssembly games can be hosted on any site, so the content script must run on every page at document_start to capture WebAssembly.Memory objects (and the game's Web Workers) as the game creates them. It does nothing on pages that don't use WebAssembly and never reads or sends page content anywhere.
```

### Remote code

```
No, I am not using remote code.
```

All code ships in the package. The script injected into the game's Web Workers is the extension's own engine code, wrapped in a blob URL at runtime.

### Data usage

- Collected data: **none** (leave every category unchecked)
- Certify all three statements: not sold to third parties, not used for unrelated purposes, not used for creditworthiness or lending.

### Privacy policy URL

```
https://wce.devsa.com.br/privacy.html
```

## Distribution

- **Visibility:** Public (or Unlisted to test first)
- **Regions:** All regions
