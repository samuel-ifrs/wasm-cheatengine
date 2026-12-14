# Chrome Web Store listing

Material to fill in the Developer Dashboard. Copy each block into the matching field.

## Package

Upload `dist/wasm-cheat-engine-<version>.zip` (`npm run build`). The name and the short description come from `_locales/*/messages.json` (12 languages), so the store shows them in each user's language.

## Store listing

- **Category:** Developer Tools
- **Language:** English (default). Add Portuguese (Brazil) with the PT description below.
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
