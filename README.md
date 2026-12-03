<p align="center">
  <img src="icons/icon128.png" width="96" alt="Wasm Cheat Engine" />
</p>

<h1 align="center">Wasm Cheat Engine</h1>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/wasm-cheat-engine/nolhagnbcmpipdlhpfhcbfdfefhjbnoc"><img src="https://img.shields.io/chrome-web-store/v/nolhagnbcmpipdlhpfhcbfdfefhjbnoc?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
</p>

<p align="center">
  <b><a href="https://chromewebstore.google.com/detail/wasm-cheat-engine/nolhagnbcmpipdlhpfhcbfdfefhjbnoc">Chrome Web Store</a></b> · <b><a href="https://wce.devsa.com.br/">Website</a></b> · <b><a href="#english">English</a></b> · <b><a href="#português">Português</a></b>
</p>

> 🌐 The extension is available in **English, Português (Brasil), Español, Deutsch, Français, Italiano, Русский, 日本語, 简体中文 and 繁體中文**, following your browser language (English is the fallback).
> A extensão está disponível em **inglês, português (Brasil), espanhol, alemão, francês, italiano, russo, japonês, chinês simplificado e chinês tradicional**, conforme o idioma do navegador (o padrão é inglês).

---

## English

A *Cheat Engine* for WebAssembly games, right inside Chrome. Scan memory, narrow down results, edit and freeze values. It also works with games that run their wasm inside **Web Workers**.

<p align="center"><img src="docs/panel.png" width="400" alt="Side panel" /></p>

### What it is

Many browser games are compiled to **WebAssembly** (Emscripten, Unity WebGL, Godot, Rust, ports of classic games...). The whole game state, like health, gold, ammo and position, lives in a single `WebAssembly.Memory`: a linear block of bytes, just like the memory of a native process.

Wasm Cheat Engine gives you access to that memory with the classic Cheat Engine workflow:

1. **Scan** for a value you see on screen (e.g. 150 gold)
2. **Change** it in the game (spend or earn gold)
3. **Narrow down** with the new value until only the right address is left
4. **Edit** or **freeze** it

Everything happens in a Chrome side panel. No DevTools, no downloading the game, no file patching.

### Features

- **Automatic capture of wasm memories** from the page, iframes and Web Workers
- **10 numeric types**: Int8, UInt8, Int16, UInt16, Int32, UInt32, Int64, UInt64, Float and Double
- **Text search** in UTF-8 and UTF-16, optionally ignoring case
- **Multi-type scans**: *All numeric types* and *All types* (numbers + text) at once, with a type column in the results. A value that does not fit a type just skips that type, so there is no noise.
- **First scan**: exact value, bigger than, smaller than, between, or **unknown initial value**
- **Next scans**: exact, bigger, smaller, between, increased, decreased, increased by X, decreased by X, changed, unchanged
- **Undo** the last scan and **cancel** a running scan (with a progress bar)
- **Aligned or byte-by-byte** scanning
- **Rounded float matching** like CE: `100` matches 99.5–100.5 and `1.25` matches 1.245–1.255
- **Pointer scan** like Cheat Engine's: finds pointer paths (`[base] +off +off…`) from the static region of the wasm module to an address, with max level and max offset, and **rescan** after restarting the game (by address or by value) to keep only the stable paths
- **Address table** with description, editable value and type, pointer entries (`P→`) resolved on every read, write and freeze, and **freeze with a per-entry interval** (in ms, or `0` for every frame)
- **Hex memory viewer** that highlights changed bytes
- **Table saved per site**, with JSON export and import
- Integers accept hex (`0xFF`)

### Why Web Worker injection matters

More and more web games run the whole engine inside a **Web Worker**. The main page only handles the screen (sometimes through `OffscreenCanvas`) and forwards input. This makes the game smoother, since game logic doesn't compete with the UI thread. But then the wasm memory **only exists inside the worker**.

That breaks most tools:

- Chrome extensions **cannot run content scripts inside workers**. They only see the page.
- Without `crossOriginIsolated` (the case for most sites) there is no `SharedArrayBuffer`, so the worker memory is **not shared** with the page at all.
- With DevTools you can pause the worker and poke at it by hand, but there is no scanning, filtering or freezing.

Wasm Cheat Engine handles this **on its own, generically**, with nothing specific to any game:

1. It intercepts every `new Worker(url)` created by the page, before the game starts.
2. It starts the worker from a small bootstrap that **loads the engine first** and then the game's original script (`importScripts` for classic workers, `import` for module workers).
3. Inside the worker, it patches `self.location`, `fetch`, `XMLHttpRequest` and `importScripts` so relative URLs still resolve against the original script URL. Emscripten (or any other toolchain) finds its `.wasm` as usual, and the game doesn't notice any difference.
4. The page engine becomes a **router**: it merges the memories of the page and all workers into a single picker, and forwards scans, reads, writes and freezes through `postMessage`. Engine messages are intercepted before they reach the game's code.

In practice:

- **It works on games other tools can't even see**, like ports that run everything in a worker (e.g. Diablo Web).
- **Freezes run inside the worker**, on the game's own thread, so values are reapplied without messaging delay.
- **Scans run inside the worker**, without copying hundreds of MB of game memory to the page.
- **Zero setup**: you don't need to know whether the game uses a worker. Its memories show up in the picker as `worker <script>: ...`.

### Installation

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/wasm-cheat-engine/nolhagnbcmpipdlhpfhcbfdfefhjbnoc)** (recommended). It's one click and Chrome keeps it updated.

**Manual install (ZIP)**

If you prefer, download the latest version from the [Releases](https://github.com/samuel-ifrs/wasm-cheatengine/releases) page.

1. Download `wasm-cheat-engine-<version>.zip` and **extract** it to a folder
2. Open `chrome://extensions` and turn on **Developer mode** (top right)
3. Click **Load unpacked** and pick the extracted folder

**Manual install (CRX)**

1. Download `wasm-cheat-engine-<version>.crx`
2. Open `chrome://extensions` with **Developer mode** on
3. **Drag** the `.crx` file onto the page

> On Windows and macOS, Chrome usually blocks or disables `.crx` extensions that don't come from the Chrome Web Store. If that happens, use the ZIP or the Chrome Web Store.

**From source**: `git clone https://github.com/samuel-ifrs/wasm-cheatengine.git` and load the repository folder with **Load unpacked**.

### How to use

1. Open the game and click the extension icon. The side panel opens next to the page.
2. Pick the memory in the top selector. Usually it's the biggest one.
3. Pick the **type** and run the **First scan**. Int32 is the most common for counters, Float for health and position, and *All types* when you're not sure.
4. Change the value in the game and run the **Next scan** with the new value, or with "increased" / "decreased" if you don't know the exact number.
5. When only a few results are left, **double-click** them to send them to the address table.
6. In the table, edit the value (Enter writes it) or check ❄ to freeze it.

> The extension must be active **before** the game loads its wasm. If the page was already open when you installed it, reload the page.

**Pointer scan (addresses that survive a restart)**

Values allocated on the heap (the player, enemies, inventory) move every time the game starts, so a plain address stops working after a reload. A pointer path starts at a fixed address in the module's **static region** and follows pointers down to the value, so it keeps working:

1. In the address table, click **⌖** on the entry (or open *Pointer scan* and type the address).
2. Check the **static region**. The extension reads it from the wasm binary when the game loads (data segments plus `__heap_base`, `__data_end` or the stack top); if it couldn't, set it by hand.
3. Run **Scan pointers**. Level 3–5 and offset `1000` (hex) are good starting points.
4. Restart the game, find the value's new address with a normal scan, then **Rescan** with *Points to address*. Repeat once or twice: what's left are stable paths.
5. Double-click a path to add it to the table as a `P→` entry. Reads, writes and freezes follow the path every time.

**Tips**
- Don't know the value (e.g. a health bar without numbers)? Use **Unknown initial value**, then "decreased" or "unchanged" after each action.
- Values with decimals on screen are usually **Float**. Counters and money are usually **Int32**.
- Player names and item names can be found with the **String** types. Edits to text keep the original length: shorter text is padded with zeros and longer text is cut.
- In the freeze column, `ms` is the reapply interval: `100` works for most cases, and `0` applies it every frame.

### How it works

```
src/inject/engine.js   MAIN world, document_start: hooks WebAssembly.Memory/Instance/
                       instantiate(Streaming)/exports and Worker; scans, writes and
                       freezes; routes commands between the page and its workers
src/inject/bridge.js   isolated world: chrome.runtime <-> engine bridge (CustomEvent/JSON)
src/panel/*            side panel (UI)
src/background.js      opens the side panel when the icon is clicked
_locales/*             translations (generated by scripts/i18n.mjs)
```

- Up to 2 million results are kept as a list (address + previous value). Above that they become a **bitset + memory snapshot**, which makes "unknown initial value" possible on large memories (1–2 GB Unity builds). Multi-type scans share a single snapshot.
- Scans run in chunks and yield the thread every ~30 ms, so the game doesn't freeze and the scan can be cancelled. An aligned scan of 256 MB takes about 250 ms.
- Each iframe gets its own engine, which covers embedded games (itch.io and similar).
- **Pointer scan**: builds a reverse map of every aligned 32-bit value that looks like a pointer (value → addresses holding it, radix-sorted), then walks backwards from the target level by level, looking for slots whose value is within `max offset` below the current address, until it reaches the static region. 128 MB of memory takes well under a second. In wasm, pointers are just 32-bit offsets into the linear memory and the static region has the same addresses on every run, which plays the role of the module base addresses in native Cheat Engine.

### Limitations

- Workers created by the page from `blob:`/`data:` URLs, `SharedWorker`s and Service Workers are not instrumented.
- If the site's CSP forbids `blob:` workers, the worker starts without instrumentation. The game still works, but the extension can't see its memory.
- memory64 (memories larger than 4 GB) is not supported.
- The pointer scan only follows 4-byte aligned pointers. When the wasm binary can't be read (page loaded before the extension), the static region has to be set by hand.
- In background tabs Chrome throttles timers to ~1 s, which affects freezes.

### Development

Requires Node 22+. No dependencies.

```bash
npm test         # engine tests
npm run build    # generates _locales/ and dist/*.zip + dist/*.crx
```

Translations live in `scripts/i18n.mjs`, which generates `_locales/`. The build signs the `.crx` with `~/.wasm-cheat-engine/key.pem` (or the path in `CRX_KEY`) and creates a new key if none exists. The key must live **outside** the extension folder (Chrome complains about `.pem` files in it). **Keep it safe**: the extension ID is derived from it.

Manual test pages (`python3 -m http.server -d test 8000`):
- `test/index.html`: wasm on the page itself
- `test/worker.html`: wasm inside a Web Worker (`?module` for a module worker)
- `test/worker-csp.html`: same, with a CSP that forbids `blob:` workers (the game must keep working)

### Credits

The idea, the name and the workflow come from [Cheat Engine](https://www.cheatengine.org/), the classic open source memory scanner created by Eric Heijnen ("Dark Byte") ([GitHub](https://github.com/cheat-engine/cheat-engine)). First and next scans, the address table with frozen values and the pointer scan with rescan all follow the way Cheat Engine does things, adapted to WebAssembly. Wasm Cheat Engine is an independent project, not affiliated with or endorsed by Cheat Engine, and shares no code with it.

### Privacy

The extension collects no data, makes no network requests and loads no remote code. See [PRIVACY.md](PRIVACY.md).

### License

[MIT](LICENSE): use, modify and redistribute it freely, including commercially, as long as you keep the copyright notice (credit to the author) in copies and derived works.

### Disclaimer

Use it in single-player games or in your own projects. Changing memory in online games may break the game's terms of service.

---

## Português

Um *Cheat Engine* para jogos WebAssembly, direto no Chrome. Busca valores na memória, filtra os resultados, edita e congela. Funciona inclusive em jogos que rodam o wasm dentro de **Web Workers**.

### O que é

Muitos jogos de navegador são compilados para **WebAssembly** (Emscripten, Unity WebGL, Godot, Rust, ports de jogos clássicos...). Todo o estado do jogo, como vida, ouro, munição e posição, fica numa única `WebAssembly.Memory`: um bloco linear de bytes, igual à memória de um processo nativo.

A Wasm Cheat Engine dá acesso a essa memória com o fluxo clássico do Cheat Engine:

1. **Busca** um valor que tu vê na tela (ex.: 150 de ouro)
2. **Muda** o valor no jogo (gasta ou ganha ouro)
3. **Refina** a busca com o valor novo até sobrar só o endereço certo
4. **Edita** ou **congela** o valor

Tudo num painel lateral do Chrome, sem DevTools, sem baixar o jogo e sem modificar nenhum arquivo.

### Funcionalidades

- **Captura automática das memórias wasm** da página, de iframes e de Web Workers
- **10 tipos numéricos**: Int8, UInt8, Int16, UInt16, Int32, UInt32, Int64, UInt64, Float e Double
- **Busca de texto** em UTF-8 e UTF-16, com opção de ignorar maiúsculas
- **Busca em vários tipos**: *Todos os tipos numéricos* e *Todos os tipos* (números + texto) de uma vez, com uma coluna de tipo nos resultados. Um valor que não cabe num tipo só pula aquele tipo, então não aparece ruído.
- **Primeira busca**: valor exato, maior que, menor que, entre, ou **valor inicial desconhecido**
- **Próximas buscas**: exato, maior, menor, entre, aumentou, diminuiu, aumentou em X, diminuiu em X, mudou, não mudou
- **Desfazer** a última busca e **cancelar** uma busca em andamento (com barra de progresso)
- **Busca alinhada ou byte a byte**
- **Float com arredondamento** igual ao CE: `100` casa com 99,5–100,5 e `1.25` com 1,245–1,255
- **Busca de ponteiros** igual à do Cheat Engine: acha caminhos de ponteiros (`[base] +off +off…`) da região estática do módulo wasm até um endereço, com nível máximo e offset máximo, e **rescan** depois de reiniciar o jogo (por endereço ou por valor) para sobrar só os caminhos estáveis
- **Tabela de endereços** com descrição, edição de valor e tipo, entradas de ponteiro (`P→`) resolvidas a cada leitura, escrita e freeze, e **freeze com intervalo configurável** por linha (em ms, ou `0` para aplicar a cada frame)
- **Visualizador hex** da memória, destacando os bytes que mudaram
- **Tabela salva por site**, com exportação e importação em JSON
- Inteiros aceitam hex (`0xFF`)

### Por que a injeção em Web Workers importa

Cada vez mais jogos web rodam o motor inteiro dentro de um **Web Worker**. A página principal só cuida da tela (às vezes via `OffscreenCanvas`) e de repassar input. Isso deixa o jogo mais fluido, porque a lógica não disputa a thread com a interface. Só que a memória wasm passa a existir **só dentro do worker**.

Isso quebra a maioria das ferramentas:

- Extensões do Chrome **não conseguem rodar content scripts dentro de workers**. Elas só enxergam a página.
- Sem `crossOriginIsolated` (o caso da maioria dos sites), não existe `SharedArrayBuffer`, então a memória do worker **não é compartilhada** com a página de jeito nenhum.
- No DevTools tu até consegue pausar o worker e mexer à mão, mas não tem busca, filtro nem freeze.

A Wasm Cheat Engine resolve isso **sozinha e de forma genérica**, sem nada específico de um jogo:

1. Intercepta qualquer `new Worker(url)` criado pela página, antes de o jogo começar.
2. Sobe o worker a partir de um pequeno script que **carrega o próprio engine primeiro** e depois o script original do jogo (`importScripts` em workers classic, `import` em workers module).
3. Dentro do worker, ajusta `self.location`, `fetch`, `XMLHttpRequest` e `importScripts` para continuarem resolvendo caminhos relativos a partir da URL original. Assim o glue do Emscripten (ou de qualquer outro toolchain) acha o `.wasm` normalmente e o jogo nem percebe a diferença.
4. O engine da página vira um **roteador**: junta as memórias da página e de todos os workers num único seletor e repassa busca, leitura, escrita e freeze via `postMessage`. As mensagens do engine são interceptadas antes de chegar no código do jogo.

Na prática:

- **Funciona em jogos que outras ferramentas nem enxergam**, como ports que rodam tudo num worker (ex.: Diablo Web).
- **O freeze roda dentro do worker**, na mesma thread do jogo, então é reaplicado sem atraso de comunicação.
- **A busca roda dentro do worker**, sem copiar centenas de MB da memória do jogo para a página.
- **Zero configuração**: não precisa saber se o jogo usa worker. As memórias aparecem no seletor como `worker <script>: ...`.

### Instalação

**[Instale pela Chrome Web Store](https://chromewebstore.google.com/detail/wasm-cheat-engine/nolhagnbcmpipdlhpfhcbfdfefhjbnoc)** (recomendado). É um clique e o Chrome mantém a extensão atualizada.

**Instalação manual (ZIP)**

Se preferir, baixe a versão mais recente na página de [Releases](https://github.com/samuel-ifrs/wasm-cheatengine/releases).

1. Baixe o `wasm-cheat-engine-<versão>.zip` e **descompacte** numa pasta
2. Abra `chrome://extensions` e ative o **Modo do desenvolvedor** (canto superior direito)
3. Clique em **Carregar sem compactação** e escolha a pasta descompactada

**Instalação manual (CRX)**

1. Baixe o `wasm-cheat-engine-<versão>.crx`
2. Abra `chrome://extensions` com o **Modo do desenvolvedor** ativo
3. **Arraste** o arquivo `.crx` para a página

> No Windows e no macOS, o Chrome costuma bloquear ou desativar extensões `.crx` que não vêm da Chrome Web Store. Se isso acontecer, use o ZIP ou a Chrome Web Store.

**Do código-fonte**: `git clone https://github.com/samuel-ifrs/wasm-cheatengine.git` e carregue a pasta do repositório em **Carregar sem compactação**.

### Como usar

1. Abra o jogo e clique no ícone da extensão. O painel lateral abre ao lado.
2. Escolha a memória no seletor do topo. Normalmente é a maior.
3. Escolha o **tipo** e faça a **Primeira busca**. Int32 é o mais comum para contadores, Float para vida e posição, e *Todos os tipos* quando tu não tiver certeza.
4. Mude o valor no jogo e faça a **Próxima busca** com o valor novo, ou com "aumentou" ou "diminuiu" se tu não souber o número exato.
5. Quando sobrarem poucos resultados, dê **duplo clique** para mandar para a tabela de endereços.
6. Na tabela, edite o valor (Enter grava) ou marque ❄ para congelar.

> A extensão precisa estar ativa **antes** de o jogo carregar o wasm. Se a página já estava aberta quando tu instalou, recarregue.

**Busca de ponteiros (endereços que sobrevivem a um reinício)**

Valores alocados no heap (o jogador, os inimigos, o inventário) mudam de lugar toda vez que o jogo começa, então um endereço simples para de funcionar depois de recarregar. Um caminho de ponteiros começa num endereço fixo da **região estática** do módulo e segue os ponteiros até o valor, então continua funcionando:

1. Na tabela de endereços, clique em **⌖** na entrada (ou abra *Busca de ponteiros* e digite o endereço).
2. Confira a **região estática**. A extensão lê essa região do binário wasm quando o jogo carrega (segmentos de dados mais `__heap_base`, `__data_end` ou o topo da pilha); se não conseguir, informe à mão.
3. Clique em **Buscar ponteiros**. Nível 3–5 e offset `1000` (hex) são um bom começo.
4. Reinicie o jogo, ache o endereço novo do valor com uma busca normal e faça o **Rescan** com *Aponta para o endereço*. Repita uma ou duas vezes: o que sobrar são os caminhos estáveis.
5. Dê duplo clique num caminho para adicioná-lo à tabela como entrada `P→`. Leitura, escrita e freeze seguem o caminho toda vez.
- Não sabe o valor (ex.: barra de vida sem número)? Use **Valor inicial desconhecido** e depois "diminuiu" ou "não mudou" a cada ação.
- Valores com casas decimais na tela costumam ser **Float**. Contadores e dinheiro, **Int32**.
- Nomes de personagem e de itens dá pra achar com os tipos **String**. A edição de texto mantém o tamanho original: texto menor é completado com zeros e texto maior é cortado.
- No freeze, `ms` é o intervalo de reaplicação: `100` está bom para a maioria dos casos, e `0` aplica a cada frame.

### Como funciona por dentro

```
src/inject/engine.js   MAIN world, document_start: intercepta WebAssembly.Memory/Instance/
                       instantiate(Streaming)/exports e Worker; busca, escrita e freeze;
                       roteador entre a página e os workers
src/inject/bridge.js   isolated world: ponte chrome.runtime <-> engine (CustomEvent/JSON)
src/panel/*            side panel (interface)
src/background.js      abre o side panel no clique do ícone
_locales/*             traduções (geradas por scripts/i18n.mjs)
```

- Até 2 milhões de resultados ficam numa lista (endereço + valor anterior). Acima disso viram um **bitset + snapshot** da memória, o que permite "valor desconhecido" em memórias grandes (Unity de 1–2 GB). As buscas de vários tipos compartilham um snapshot só.
- A busca roda em blocos e cede a thread a cada ~30 ms, então o jogo não trava e dá para cancelar. Uma memória de 256 MB alinhada leva cerca de 250 ms.
- Cada iframe tem o seu engine, o que cobre jogos embutidos (itch.io e afins).
- **Busca de ponteiros**: monta um mapa reverso de todo valor de 32 bits alinhado que parece um ponteiro (valor → endereços que guardam esse valor, ordenado com radix sort) e anda de trás para frente a partir do alvo, nível por nível, procurando slots cujo valor esteja até `offset máximo` abaixo do endereço atual, até chegar na região estática. 128 MB de memória levam bem menos de um segundo. Em wasm, ponteiros são só offsets de 32 bits dentro da memória linear, e a região estática tem os mesmos endereços em toda execução, o que faz o papel dos endereços base dos módulos no Cheat Engine nativo.

### Limitações

- Workers que a própria página cria a partir de `blob:`/`data:`, `SharedWorker` e Service Workers não são instrumentados.
- Se o CSP do site proibir workers `blob:`, o worker sobe sem instrumentação. O jogo continua funcionando, só que sem a extensão.
- memory64 (memórias maiores que 4 GB) não é suportado.
- A busca de ponteiros só segue ponteiros alinhados em 4 bytes. Quando não dá para ler o binário wasm (a página carregou antes da extensão), a região estática tem que ser informada à mão.
- Em aba em segundo plano, o Chrome limita timers a ~1 s, o que afeta o freeze.

### Desenvolvimento

Requer Node 22+. Não há dependências.

```bash
npm test         # testes do engine
npm run build    # gera _locales/ e dist/*.zip + dist/*.crx
```

As traduções ficam em `scripts/i18n.mjs`, que gera a pasta `_locales/`. O build assina o `.crx` com `~/.wasm-cheat-engine/key.pem` (ou o caminho em `CRX_KEY`) e gera uma chave nova se ela não existir. A chave precisa ficar **fora** da pasta da extensão (o Chrome reclama de arquivos `.pem` lá dentro). **Guarde essa chave**: o ID da extensão é derivado dela.

Páginas para teste manual (`python3 -m http.server -d test 8000`):
- `test/index.html`: wasm na própria página
- `test/worker.html`: wasm dentro de um Web Worker (`?module` para worker do tipo module)
- `test/worker-csp.html`: o mesmo, com um CSP que proíbe workers `blob:` (o jogo tem que continuar funcionando)

### Créditos

A ideia, o nome e o fluxo de uso vêm do [Cheat Engine](https://www.cheatengine.org/), o clássico scanner de memória open source criado por Eric Heijnen ("Dark Byte") ([GitHub](https://github.com/cheat-engine/cheat-engine)). Primeira e próximas buscas, a tabela de endereços com valores congelados e a busca de ponteiros com rescan seguem o jeito do Cheat Engine, adaptados pra WebAssembly. A Wasm Cheat Engine é um projeto independente, sem afiliação nem endosso do Cheat Engine, e não compartilha código com ele.

### Privacidade

A extensão não coleta dados, não faz requisições de rede e não carrega código remoto. Veja o [PRIVACY.md](PRIVACY.md).

### Licença

[MIT](LICENSE): pode usar, modificar e redistribuir à vontade, inclusive para fins comerciais, desde que mantenha o aviso de copyright (o crédito ao autor) nas cópias e nos trabalhos derivados.

### Aviso

Use em jogos single-player ou nos teus próprios projetos. Alterar memória em jogos online pode violar os termos de uso do jogo.
