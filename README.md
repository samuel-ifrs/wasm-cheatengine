<p align="center">
  <img src="icons/icon128.png" width="96" alt="Wasm Cheat Engine" />
</p>

<h1 align="center">Wasm Cheat Engine</h1>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/wasm-cheat-engine/nolhagnbcmpipdlhpfhcbfdfefhjbnoc"><img src="https://img.shields.io/chrome-web-store/v/nolhagnbcmpipdlhpfhcbfdfefhjbnoc?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
</p>

<p align="center">
  <b><a href="https://chromewebstore.google.com/detail/wasm-cheat-engine/nolhagnbcmpipdlhpfhcbfdfefhjbnoc">Chrome Web Store</a></b> · <b><a href="https://wce.devsa.com.br/">Website</a></b> · <b><a href="#english">English</a></b> · <b><a href="#português">Português</a></b> · <b><a href="#română">Română</a></b> · <b><a href="#हिन्दी">हिन्दी</a></b>
</p>

> 🌐 The extension is available in **English, Português (Brasil), Español, Deutsch, Français, Italiano, Română, Русский, हिन्दी, 日本語, 简体中文 and 繁體中文**, following your browser language (English is the fallback). Want a better translation? [Open an issue](https://github.com/samuel-ifrs/wasm-cheatengine/issues/new) in your native language.
> A extensão está disponível em **inglês, português (Brasil), espanhol, alemão, francês, italiano, romeno, russo, hindi, japonês, chinês simplificado e chinês tradicional**, conforme o idioma do navegador (o padrão é inglês). Quer melhorar uma tradução? [Abra uma issue](https://github.com/samuel-ifrs/wasm-cheatengine/issues/new) no seu idioma nativo.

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

---

## Română

Un *Cheat Engine* pentru jocuri WebAssembly, direct în Chrome. Scanează memoria, restrânge rezultatele, editează și îngheață valori. Funcționează și cu jocurile care rulează wasm-ul în **Web Workers**.

<p align="center"><img src="docs/panel.png" width="400" alt="Panou lateral" /></p>

### Ce este

Multe jocuri din browser sunt compilate în **WebAssembly** (Emscripten, Unity WebGL, Godot, Rust, porturi ale jocurilor clasice...). Întreaga stare a jocului, precum viața, aurul, muniția și poziția, se află într-un singur `WebAssembly.Memory`: un bloc liniar de octeți, exact ca memoria unui proces nativ.

Wasm Cheat Engine îți oferă acces la această memorie cu fluxul de lucru clasic din Cheat Engine:

1. **Caută** o valoare pe care o vezi pe ecran (de ex. 150 de aur)
2. **Modific-o** în joc (cheltuiește sau câștigă aur)
3. **Restrânge** căutarea cu noua valoare până rămâne doar adresa corectă
4. **Editeaz-o** sau **îngheaț-o**

Totul se întâmplă într-un panou lateral din Chrome. Fără DevTools, fără descărcarea jocului, fără modificarea fișierelor.

### Funcționalități

- **Capturare automată a memoriilor wasm** din pagină, din iframe-uri și din Web Workers
- **10 tipuri numerice**: Int8, UInt8, Int16, UInt16, Int32, UInt32, Int64, UInt64, Float și Double
- **Căutare de text** în UTF-8 și UTF-16, opțional fără a ține cont de majuscule
- **Căutări pe mai multe tipuri**: *Toate tipurile numerice* și *Toate tipurile* (numere + text) deodată, cu o coloană de tip în rezultate. O valoare care nu încape într-un tip doar sare peste acel tip, așa că nu apare zgomot.
- **Prima căutare**: valoare exactă, mai mare decât, mai mică decât, între, sau **valoare inițială necunoscută**
- **Căutările următoare**: exactă, mai mare, mai mică, între, a crescut, a scăzut, a crescut cu X, a scăzut cu X, schimbat, neschimbat
- **Anularea** ultimei căutări și **oprirea** unei căutări în curs (cu bară de progres)
- Scanare **aliniată sau octet cu octet**
- **Potrivire rotunjită pentru float** ca în CE: `100` se potrivește cu 99.5–100.5, iar `1.25` cu 1.245–1.255
- **Scanare de pointeri** ca în Cheat Engine: găsește căi de pointeri (`[base] +off +off…`) din regiunea statică a modulului wasm până la o adresă, cu nivel maxim și offset maxim, și **rescanare** după repornirea jocului (după adresă sau după valoare) pentru a păstra doar căile stabile
- **Tabel de adrese** cu descriere, valoare și tip editabile, intrări de tip pointer (`P→`) rezolvate la fiecare citire, scriere și înghețare, și **înghețare cu interval propriu pentru fiecare intrare** (în ms, sau `0` pentru fiecare cadru)
- **Vizualizator hex al memoriei** care evidențiază octeții modificați
- **Tabel salvat pentru fiecare site**, cu export și import JSON
- Numerele întregi acceptă hex (`0xFF`)

### De ce contează injectarea în Web Workers

Tot mai multe jocuri web rulează întregul motor într-un **Web Worker**. Pagina principală se ocupă doar de afișare (uneori prin `OffscreenCanvas`) și transmite intrările. Asta face jocul mai fluid, deoarece logica jocului nu concurează cu firul de execuție al interfeței. Dar atunci memoria wasm **există doar în interiorul worker-ului**.

Asta îi încurcă pe majoritatea instrumentelor:

- Extensiile Chrome **nu pot rula content scripts în workers**. Ele văd doar pagina.
- Fără `crossOriginIsolated` (cazul majorității site-urilor) nu există `SharedArrayBuffer`, așa că memoria worker-ului **nu este deloc partajată** cu pagina.
- Cu DevTools poți pune worker-ul pe pauză și îl poți inspecta manual, dar fără căutare, filtrare sau înghețare.

Wasm Cheat Engine se ocupă de asta **singur, în mod generic**, fără nimic specific vreunui joc:

1. Interceptează fiecare `new Worker(url)` creat de pagină, înainte de pornirea jocului.
2. Pornește worker-ul dintr-un mic bootstrap care **încarcă mai întâi motorul** și apoi scriptul original al jocului (`importScripts` pentru workers clasici, `import` pentru module workers).
3. În interiorul worker-ului, modifică `self.location`, `fetch`, `XMLHttpRequest` și `importScripts` astfel încât URL-urile relative să fie rezolvate în continuare față de URL-ul scriptului original. Emscripten (sau orice alt toolchain) își găsește fișierul `.wasm` ca de obicei, iar jocul nu observă nicio diferență.
4. Motorul din pagină devine un **router**: unește memoriile paginii și ale tuturor worker-ilor într-un singur selector și transmite căutările, citirile, scrierile și înghețările prin `postMessage`. Mesajele motorului sunt interceptate înainte să ajungă la codul jocului.

În practică:

- **Funcționează cu jocuri pe care alte instrumente nici măcar nu le văd**, precum porturile care rulează totul într-un worker (de ex. Diablo Web).
- **Înghețările rulează în interiorul worker-ului**, pe firul de execuție al jocului, așa că valorile sunt reaplicate fără întârzierea mesajelor.
- **Căutările rulează în interiorul worker-ului**, fără a copia sute de MB din memoria jocului în pagină.
- **Zero configurare**: nu trebuie să știi dacă jocul folosește un worker. Memoriile lui apar în selector ca `worker <script>: ...`.

### Instalare

**[Instalează din Chrome Web Store](https://chromewebstore.google.com/detail/wasm-cheat-engine/nolhagnbcmpipdlhpfhcbfdfefhjbnoc)** (recomandat). E nevoie de un singur clic, iar Chrome o ține la zi.

**Instalare manuală (ZIP)**

Dacă preferi, descarcă cea mai recentă versiune de pe pagina [Releases](https://github.com/samuel-ifrs/wasm-cheatengine/releases).

1. Descarcă `wasm-cheat-engine-<version>.zip` și **extrage-l** într-un folder
2. Deschide `chrome://extensions` și activează **Modul pentru dezvoltatori** (dreapta sus)
3. Dă clic pe **Încarcă extensia neîmpachetată** și alege folderul extras

**Instalare manuală (CRX)**

1. Descarcă `wasm-cheat-engine-<version>.crx`
2. Deschide `chrome://extensions` cu **Modul pentru dezvoltatori** activat
3. **Trage** fișierul `.crx` în pagină

> Pe Windows și macOS, Chrome de obicei blochează sau dezactivează extensiile `.crx` care nu provin din Chrome Web Store. Dacă se întâmplă asta, folosește ZIP-ul sau Chrome Web Store.

**Din codul sursă**: `git clone https://github.com/samuel-ifrs/wasm-cheatengine.git` și încarcă folderul depozitului cu **Încarcă extensia neîmpachetată**.

### Cum se folosește

1. Deschide jocul și dă clic pe pictograma extensiei. Panoul lateral se deschide lângă pagină.
2. Alege memoria din selectorul de sus. De obicei este cea mai mare.
3. Alege **tipul** și rulează **Prima căutare**. Int32 este cel mai des întâlnit pentru contoare, Float pentru viață și poziție, iar *Toate tipurile* când nu ești sigur.
4. Modifică valoarea în joc și rulează **Căutarea următoare** cu noua valoare, sau cu „a crescut” / „a scăzut” dacă nu știi numărul exact.
5. Când au mai rămas doar câteva rezultate, **dă dublu clic** pe ele pentru a le trimite în tabelul de adrese.
6. În tabel, editează valoarea (Enter o scrie) sau bifează ❄ pentru a o îngheța.

> Extensia trebuie să fie activă **înainte** ca jocul să își încarce wasm-ul. Dacă pagina era deja deschisă când ai instalat-o, reîncarcă pagina.

**Scanare de pointeri (adrese care supraviețuiesc unei reporniri)**

Valorile alocate în heap (jucătorul, inamicii, inventarul) se mută la fiecare pornire a jocului, așa că o adresă simplă nu mai funcționează după o reîncărcare. O cale de pointeri pornește de la o adresă fixă din **regiunea statică** a modulului și urmează pointerii până la valoare, așa că rămâne valabilă:

1. În tabelul de adrese, dă clic pe **⌖** în dreptul intrării (sau deschide *Scanare de pointeri* și introdu adresa).
2. Verifică **regiunea statică**. Extensia o citește din binarul wasm când se încarcă jocul (segmentele de date plus `__heap_base`, `__data_end` sau vârful stivei); dacă nu a reușit, seteaz-o manual.
3. Rulează **Scanează pointeri**. Nivelul 3–5 și offsetul `1000` (hex) sunt un bun punct de plecare.
4. Repornește jocul, găsește noua adresă a valorii cu o căutare normală, apoi apasă **Rescanează** cu *Indică spre adresa*. Repetă o dată sau de două ori: ce rămâne sunt căile stabile.
5. Dă dublu clic pe o cale pentru a o adăuga în tabel ca intrare `P→`. Citirile, scrierile și înghețările urmează calea de fiecare dată.

**Sfaturi**
- Nu cunoști valoarea (de ex. o bară de viață fără numere)? Folosește **Valoare inițială necunoscută**, apoi „a scăzut” sau „neschimbat” după fiecare acțiune.
- Valorile cu zecimale pe ecran sunt de obicei **Float**. Contoarele și banii sunt de obicei **Int32**.
- Numele jucătorilor și ale obiectelor pot fi găsite cu tipurile **Text**. Editările de text păstrează lungimea originală: textul mai scurt este completat cu zerouri, iar cel mai lung este trunchiat.
- În coloana de înghețare, `ms` este intervalul de reaplicare: `100` funcționează în majoritatea cazurilor, iar `0` o aplică la fiecare cadru.

### Cum funcționează

```
src/inject/engine.js   lumea MAIN, document_start: interceptează WebAssembly.Memory/Instance/
                       instantiate(Streaming)/exports și Worker; căutări, scrieri și
                       înghețări; rutează comenzile între pagină și workers
src/inject/bridge.js   lumea izolată: punte chrome.runtime <-> motor (CustomEvent/JSON)
src/panel/*            panoul lateral (UI)
src/background.js      deschide panoul lateral la clic pe pictogramă
_locales/*             traduceri (generate de scripts/i18n.mjs)
```

- Până la 2 milioane de rezultate sunt păstrate ca listă (adresă + valoare anterioară). Peste acest prag devin un **bitset + snapshot al memoriei**, ceea ce face posibilă „valoarea inițială necunoscută” pe memorii mari (build-uri Unity de 1–2 GB). Căutările pe mai multe tipuri folosesc un singur snapshot comun.
- Căutările rulează pe bucăți și eliberează firul de execuție la fiecare ~30 ms, astfel încât jocul nu se blochează și căutarea poate fi oprită. O căutare aliniată pe 256 MB durează aproximativ 250 ms.
- Fiecare iframe primește propriul motor, ceea ce acoperă jocurile încorporate (itch.io și similare).
- **Scanarea de pointeri**: construiește o hartă inversă a fiecărei valori aliniate pe 32 de biți care arată ca un pointer (valoare → adresele care o conțin, sortate radix), apoi parcurge înapoi de la țintă nivel cu nivel, căutând sloturi a căror valoare se află cu cel mult `max offset` sub adresa curentă, până ajunge la regiunea statică. 128 MB de memorie durează cu mult sub o secundă. În wasm, pointerii sunt doar offseturi pe 32 de biți în memoria liniară, iar regiunea statică are aceleași adrese la fiecare rulare, jucând rolul adreselor de bază ale modulelor din Cheat Engine nativ.

### Limitări

- Workers creați de pagină din URL-uri `blob:`/`data:`, `SharedWorker`-ele și Service Workers nu sunt instrumentați.
- Dacă CSP-ul site-ului interzice workers `blob:`, worker-ul pornește fără instrumentare. Jocul funcționează în continuare, dar extensia nu îi poate vedea memoria.
- memory64 (memorii mai mari de 4 GB) nu este suportat.
- Scanarea de pointeri urmează doar pointeri aliniați la 4 octeți. Când binarul wasm nu poate fi citit (pagină încărcată înaintea extensiei), regiunea statică trebuie setată manual.
- În filele din fundal, Chrome limitează temporizatoarele la ~1 s, ceea ce afectează înghețările.

### Dezvoltare

Necesită Node 22+. Fără dependențe.

```bash
npm test         # engine tests
npm run build    # generates _locales/ and dist/*.zip + dist/*.crx
```

Traducerile se află în `scripts/i18n.mjs`, care generează `_locales/`. Build-ul semnează fișierul `.crx` cu `~/.wasm-cheat-engine/key.pem` (sau calea din `CRX_KEY`) și creează o cheie nouă dacă nu există niciuna. Cheia trebuie să stea **în afara** folderului extensiei (Chrome se plânge de fișierele `.pem` din el). **Păstreaz-o în siguranță**: ID-ul extensiei este derivat din ea.

Pagini de test manual (`python3 -m http.server -d test 8000`):
- `test/index.html`: wasm direct în pagină
- `test/worker.html`: wasm într-un Web Worker (`?module` pentru un module worker)
- `test/worker-csp.html`: la fel, cu un CSP care interzice workers `blob:` (jocul trebuie să funcționeze în continuare)

### Credite

Ideea, numele și fluxul de lucru provin din [Cheat Engine](https://www.cheatengine.org/), clasicul scanner de memorie open source creat de Eric Heijnen („Dark Byte”) ([GitHub](https://github.com/cheat-engine/cheat-engine)). Prima căutare și căutările următoare, tabelul de adrese cu valori înghețate și scanarea de pointeri cu rescanare urmează toate modul de lucru din Cheat Engine, adaptat pentru WebAssembly. Wasm Cheat Engine este un proiect independent, neafiliat cu Cheat Engine și nesusținut de acesta, și nu are cod comun cu el.

### Confidențialitate

Extensia nu colectează date, nu face cereri de rețea și nu încarcă cod de la distanță. Vezi [PRIVACY.md](PRIVACY.md).

### Licență

[MIT](LICENSE): o poți folosi, modifica și redistribui liber, inclusiv în scop comercial, cu condiția să păstrezi nota de copyright (creditul autorului) în copii și în lucrările derivate.

### Declinarea responsabilității

Folosește-o în jocuri single-player sau în propriile proiecte. Modificarea memoriei în jocurile online poate încălca termenii și condițiile jocului.

---

## हिन्दी

WebAssembly गेम्स के लिए एक *Cheat Engine*, सीधे Chrome के अंदर। मेमोरी स्कैन करें, रिज़ल्ट्स को छाँटें, वैल्यूज़ एडिट और फ्रीज़ करें। यह उन गेम्स के साथ भी काम करता है जो अपना wasm **Web Workers** के अंदर चलाते हैं।

<p align="center"><img src="docs/panel.png" width="400" alt="Side panel" /></p>

### यह क्या है

कई ब्राउज़र गेम्स **WebAssembly** में कंपाइल होते हैं (Emscripten, Unity WebGL, Godot, Rust, क्लासिक गेम्स के पोर्ट...)। गेम की पूरी स्टेट, जैसे हेल्थ, गोल्ड, एम्मो और पोज़िशन, एक ही `WebAssembly.Memory` में रहती है: बाइट्स का एक लीनियर ब्लॉक, बिल्कुल किसी नेटिव प्रोसेस की मेमोरी की तरह।

Wasm Cheat Engine आपको क्लासिक Cheat Engine वर्कफ़्लो के साथ उस मेमोरी तक पहुँच देता है:

1. स्क्रीन पर दिख रही किसी वैल्यू को **स्कैन** करें (जैसे 150 गोल्ड)
2. गेम में उसे **बदलें** (गोल्ड खर्च करें या कमाएँ)
3. नई वैल्यू के साथ **छाँटें**, जब तक सिर्फ़ सही एड्रेस न बचे
4. उसे **एडिट** या **फ्रीज़** करें

सब कुछ Chrome के साइड पैनल में होता है। न DevTools, न गेम डाउनलोड करना, न फ़ाइल पैच करना।

### फ़ीचर्स

- पेज, iframes और Web Workers से **wasm मेमोरीज़ का ऑटोमैटिक कैप्चर**
- **10 न्यूमेरिक टाइप्स**: Int8, UInt8, Int16, UInt16, Int32, UInt32, Int64, UInt64, Float और Double
- UTF-8 और UTF-16 में **टेक्स्ट सर्च**, चाहें तो केस को नज़रअंदाज़ करते हुए
- **मल्टी-टाइप स्कैन**: *सभी संख्यात्मक प्रकार* और *सभी प्रकार* (नंबर + टेक्स्ट) एक साथ, रिज़ल्ट्स में टाइप कॉलम के साथ। जो वैल्यू किसी टाइप में फ़िट नहीं होती, वह बस उस टाइप को छोड़ देती है, इसलिए कोई फ़ालतू शोर नहीं आता।
- **पहला स्कैन**: एग्ज़ैक्ट वैल्यू, इससे बड़ा, इससे छोटा, इनके बीच, या **अज्ञात शुरुआती मान**
- **अगले स्कैन**: एग्ज़ैक्ट, बड़ा, छोटा, इनके बीच, बढ़ा, घटा, X से बढ़ा, X से घटा, बदला, नहीं बदला
- पिछले स्कैन को **अनडू** करें और चल रहे स्कैन को **कैंसल** करें (प्रोग्रेस बार के साथ)
- **अलाइन्ड या बाइट-बाय-बाइट** स्कैनिंग
- CE की तरह **राउंडेड float मैचिंग**: `100` 99.5–100.5 से मैच करता है और `1.25` 1.245–1.255 से
- Cheat Engine जैसा **पॉइंटर स्कैन**: wasm मॉड्यूल के स्टैटिक रीजन से किसी एड्रेस तक के पॉइंटर पाथ (`[base] +off +off…`) ढूँढता है, max level और max offset के साथ, और गेम रीस्टार्ट करने के बाद **फिर से स्कैन करें** (एड्रेस या वैल्यू से) ताकि सिर्फ़ स्टेबल पाथ बचें
- **एड्रेस टेबल**, जिसमें डिस्क्रिप्शन, एडिट करने लायक वैल्यू और टाइप, पॉइंटर एंट्रीज़ (`P→`) जो हर रीड, राइट और फ्रीज़ पर रिज़ॉल्व होती हैं, और **हर एंट्री के अपने इंटरवल के साथ फ्रीज़** (ms में, या हर फ़्रेम के लिए `0`)
- **हेक्स मेमोरी व्यूअर** जो बदले हुए बाइट्स को हाइलाइट करता है
- **हर साइट के लिए टेबल सेव**, JSON एक्सपोर्ट और इम्पोर्ट के साथ
- इंटीजर्स हेक्स (`0xFF`) भी लेते हैं

### Web Worker इंजेक्शन क्यों ज़रूरी है

ज़्यादा से ज़्यादा वेब गेम्स पूरा इंजन एक **Web Worker** के अंदर चलाते हैं। मेन पेज सिर्फ़ स्क्रीन संभालता है (कभी-कभी `OffscreenCanvas` के ज़रिए) और इनपुट आगे भेजता है। इससे गेम ज़्यादा स्मूद चलता है, क्योंकि गेम लॉजिक UI थ्रेड से मुकाबला नहीं करता। लेकिन तब wasm मेमोरी **सिर्फ़ worker के अंदर मौजूद होती है**।

इससे ज़्यादातर टूल्स काम करना बंद कर देते हैं:

- Chrome एक्सटेंशन **workers के अंदर content scripts नहीं चला सकते**। उन्हें सिर्फ़ पेज दिखता है।
- `crossOriginIsolated` के बिना (जो ज़्यादातर साइट्स का हाल है) `SharedArrayBuffer` नहीं होता, इसलिए worker की मेमोरी पेज के साथ बिल्कुल भी **शेयर नहीं होती**।
- DevTools से आप worker को पॉज़ करके हाथ से टटोल सकते हैं, लेकिन वहाँ न स्कैनिंग है, न फ़िल्टरिंग, न फ्रीज़िंग।

Wasm Cheat Engine इसे **खुद ही, जेनेरिक तरीके से** संभालता है, किसी भी गेम के लिए कुछ खास किए बिना:

1. यह पेज द्वारा बनाए गए हर `new Worker(url)` को गेम शुरू होने से पहले ही इंटरसेप्ट कर लेता है।
2. यह worker को एक छोटे बूटस्ट्रैप से शुरू करता है जो **पहले इंजन लोड करता है** और फिर गेम की ओरिजिनल स्क्रिप्ट (क्लासिक workers के लिए `importScripts`, मॉड्यूल workers के लिए `import`)।
3. worker के अंदर, यह `self.location`, `fetch`, `XMLHttpRequest` और `importScripts` को पैच करता है ताकि रिलेटिव URLs अब भी ओरिजिनल स्क्रिप्ट URL के हिसाब से रिज़ॉल्व हों। Emscripten (या कोई भी दूसरा टूलचेन) अपनी `.wasm` हमेशा की तरह ढूँढ लेता है, और गेम को कोई फ़र्क़ महसूस नहीं होता।
4. पेज का इंजन एक **राउटर** बन जाता है: यह पेज और सभी workers की मेमोरीज़ को एक ही पिकर में जोड़ देता है, और स्कैन, रीड, राइट और फ्रीज़ को `postMessage` के ज़रिए आगे भेजता है। इंजन के मैसेज गेम के कोड तक पहुँचने से पहले ही इंटरसेप्ट हो जाते हैं।

असल में इसका मतलब:

- **यह उन गेम्स पर काम करता है जिन्हें दूसरे टूल्स देख भी नहीं पाते**, जैसे वे पोर्ट जो सब कुछ एक worker में चलाते हैं (जैसे Diablo Web)।
- **फ्रीज़ worker के अंदर चलते हैं**, गेम के अपने थ्रेड पर, इसलिए वैल्यूज़ बिना मैसेजिंग डिले के दोबारा लागू होती हैं।
- **स्कैन worker के अंदर चलते हैं**, गेम की सैकड़ों MB मेमोरी को पेज पर कॉपी किए बिना।
- **ज़ीरो सेटअप**: आपको यह जानने की ज़रूरत नहीं कि गेम worker इस्तेमाल करता है या नहीं। उसकी मेमोरीज़ पिकर में `worker <script>: ...` के रूप में दिखती हैं।

### इंस्टॉलेशन

**[Chrome Web Store से इंस्टॉल करें](https://chromewebstore.google.com/detail/wasm-cheat-engine/nolhagnbcmpipdlhpfhcbfdfefhjbnoc)** (सुझाया गया)। बस एक क्लिक, और Chrome इसे अपडेट रखता है।

**मैनुअल इंस्टॉल (ZIP)**

अगर आप चाहें, तो [Releases](https://github.com/samuel-ifrs/wasm-cheatengine/releases) पेज से लेटेस्ट वर्ज़न डाउनलोड करें।

1. `wasm-cheat-engine-<version>.zip` डाउनलोड करें और उसे किसी फ़ोल्डर में **एक्सट्रैक्ट** करें
2. `chrome://extensions` खोलें और **डेवलपर मोड** ऑन करें (ऊपर दाईं ओर)
3. **अनपैक्ड लोड करें** पर क्लिक करें और एक्सट्रैक्ट किया हुआ फ़ोल्डर चुनें

**मैनुअल इंस्टॉल (CRX)**

1. `wasm-cheat-engine-<version>.crx` डाउनलोड करें
2. **डेवलपर मोड** ऑन करके `chrome://extensions` खोलें
3. `.crx` फ़ाइल को पेज पर **ड्रैग** करें

> Windows और macOS पर, Chrome आमतौर पर उन `.crx` एक्सटेंशन्स को ब्लॉक या डिसेबल कर देता है जो Chrome Web Store से नहीं आते। अगर ऐसा हो, तो ZIP या Chrome Web Store इस्तेमाल करें।

**सोर्स से**: `git clone https://github.com/samuel-ifrs/wasm-cheatengine.git` करें और रिपॉज़िटरी फ़ोल्डर को **अनपैक्ड लोड करें** से लोड करें।

### इस्तेमाल कैसे करें

1. गेम खोलें और एक्सटेंशन आइकन पर क्लिक करें। साइड पैनल पेज के बगल में खुल जाता है।
2. ऊपर वाले सेलेक्टर में मेमोरी चुनें। आमतौर पर यह सबसे बड़ी वाली होती है।
3. **टाइप** चुनें और **पहला स्कैन** चलाएँ। काउंटर्स के लिए Int32 सबसे आम है, हेल्थ और पोज़िशन के लिए Float, और जब पक्का न हो तो *सभी प्रकार*।
4. गेम में वैल्यू बदलें और नई वैल्यू के साथ **अगला स्कैन** चलाएँ, या अगर सटीक नंबर नहीं पता तो "बढ़ा" / "घटा" के साथ।
5. जब कुछ ही रिज़ल्ट्स बचें, तो उन पर **डबल-क्लिक** करके उन्हें एड्रेस टेबल में भेजें।
6. टेबल में वैल्यू एडिट करें (Enter दबाने पर वह लिख दी जाती है) या उसे फ्रीज़ करने के लिए ❄ चेक करें।

> गेम के अपना wasm लोड करने से **पहले** एक्सटेंशन एक्टिव होना चाहिए। अगर इंस्टॉल करते समय पेज पहले से खुला था, तो पेज रीलोड करें।

**पॉइंटर स्कैन (ऐसे एड्रेस जो रीस्टार्ट के बाद भी काम करें)**

हीप पर एलोकेट होने वाली वैल्यूज़ (प्लेयर, दुश्मन, इन्वेंटरी) हर बार गेम शुरू होने पर जगह बदल लेती हैं, इसलिए एक सादा एड्रेस रीलोड के बाद काम करना बंद कर देता है। पॉइंटर पाथ मॉड्यूल के **स्टैटिक रीजन** में एक फ़िक्स्ड एड्रेस से शुरू होता है और पॉइंटर्स को फ़ॉलो करते हुए वैल्यू तक पहुँचता है, इसलिए वह काम करता रहता है:

1. एड्रेस टेबल में, एंट्री पर **⌖** क्लिक करें (या *पॉइंटर स्कैन* खोलें और एड्रेस टाइप करें)।
2. **स्टैटिक रीजन** चेक करें। गेम लोड होने पर एक्सटेंशन इसे wasm बाइनरी से पढ़ लेता है (डेटा सेगमेंट्स के साथ `__heap_base`, `__data_end` या स्टैक टॉप); अगर नहीं पढ़ पाया, तो इसे हाथ से सेट करें।
3. **पॉइंटर स्कैन करें** चलाएँ। लेवल 3–5 और ऑफ़सेट `1000` (हेक्स) शुरुआत के लिए अच्छे हैं।
4. गेम रीस्टार्ट करें, नॉर्मल स्कैन से वैल्यू का नया एड्रेस ढूँढें, फिर *इस एड्रेस की ओर इशारा करता है* के साथ **फिर से स्कैन करें**। इसे एक-दो बार दोहराएँ: जो बचते हैं वे स्टेबल पाथ हैं।
5. किसी पाथ पर डबल-क्लिक करके उसे `P→` एंट्री के रूप में टेबल में जोड़ें। रीड, राइट और फ्रीज़ हर बार उसी पाथ को फ़ॉलो करते हैं।

**टिप्स**
- वैल्यू नहीं पता (जैसे बिना नंबर वाला हेल्थ बार)? **अज्ञात शुरुआती मान** इस्तेमाल करें, फिर हर एक्शन के बाद "घटा" या "नहीं बदला"।
- स्क्रीन पर दशमलव वाली वैल्यूज़ आमतौर पर **Float** होती हैं। काउंटर्स और पैसे आमतौर पर **Int32** होते हैं।
- प्लेयर के नाम और आइटम के नाम **स्ट्रिंग** टाइप्स से ढूँढे जा सकते हैं। टेक्स्ट एडिट करने पर ओरिजिनल लंबाई बनी रहती है: छोटे टेक्स्ट के बाकी हिस्से में ज़ीरो भर दिए जाते हैं और लंबा टेक्स्ट काट दिया जाता है।
- फ्रीज़ कॉलम में, `ms` दोबारा लागू करने का इंटरवल है: ज़्यादातर मामलों में `100` काम करता है, और `0` इसे हर फ़्रेम पर लागू करता है।

### यह कैसे काम करता है

```
src/inject/engine.js   MAIN world, document_start: WebAssembly.Memory/Instance/
                       instantiate(Streaming)/exports और Worker को हुक करता है; स्कैन, राइट और
                       फ्रीज़ करता है; पेज और उसके workers के बीच कमांड्स रूट करता है
src/inject/bridge.js   isolated world: chrome.runtime <-> इंजन ब्रिज (CustomEvent/JSON)
src/panel/*            साइड पैनल (UI)
src/background.js      आइकन पर क्लिक करने पर साइड पैनल खोलता है
_locales/*             अनुवाद (scripts/i18n.mjs द्वारा जनरेट किए गए)
```

- 20 लाख तक रिज़ल्ट्स एक लिस्ट (एड्रेस + पिछली वैल्यू) के रूप में रखे जाते हैं। इससे ज़्यादा होने पर वे **बिटसेट + मेमोरी स्नैपशॉट** बन जाते हैं, जिससे बड़ी मेमोरीज़ (1–2 GB वाले Unity बिल्ड्स) पर भी "अज्ञात शुरुआती मान" मुमकिन हो पाता है। मल्टी-टाइप स्कैन एक ही स्नैपशॉट शेयर करते हैं।
- स्कैन चंक्स में चलते हैं और हर ~30 ms पर थ्रेड छोड़ देते हैं, ताकि गेम अटके नहीं और स्कैन कैंसल किया जा सके। 256 MB का अलाइन्ड स्कैन लगभग 250 ms लेता है।
- हर iframe को अपना इंजन मिलता है, जिससे एम्बेडेड गेम्स (itch.io और इसी तरह की साइट्स) भी कवर हो जाते हैं।
- **पॉइंटर स्कैन**: हर उस अलाइन्ड 32-बिट वैल्यू का एक रिवर्स मैप बनाता है जो पॉइंटर जैसी दिखती है (वैल्यू → उसे रखने वाले एड्रेस, radix-sorted), फिर टारगेट से लेवल-दर-लेवल पीछे की ओर चलता है, ऐसे स्लॉट ढूँढते हुए जिनकी वैल्यू मौजूदा एड्रेस से `max offset` के अंदर नीचे हो, जब तक कि वह स्टैटिक रीजन तक न पहुँच जाए। 128 MB मेमोरी में एक सेकंड से भी काफ़ी कम समय लगता है। wasm में, पॉइंटर्स सिर्फ़ लीनियर मेमोरी के अंदर 32-बिट ऑफ़सेट्स होते हैं और स्टैटिक रीजन के एड्रेस हर रन में एक जैसे रहते हैं, जो नेटिव Cheat Engine में मॉड्यूल बेस एड्रेस वाली भूमिका निभाता है।

### सीमाएँ

- पेज द्वारा `blob:`/`data:` URLs से बनाए गए workers, `SharedWorker`s और Service Workers इंस्ट्रुमेंट नहीं होते।
- अगर साइट की CSP `blob:` workers की इजाज़त नहीं देती, तो worker बिना इंस्ट्रुमेंटेशन के शुरू होता है। गेम फिर भी काम करता है, लेकिन एक्सटेंशन उसकी मेमोरी नहीं देख पाता।
- memory64 (4 GB से बड़ी मेमोरीज़) सपोर्टेड नहीं है।
- पॉइंटर स्कैन सिर्फ़ 4-बाइट अलाइन्ड पॉइंटर्स को फ़ॉलो करता है। जब wasm बाइनरी पढ़ी नहीं जा सकती (पेज एक्सटेंशन से पहले लोड हो गया हो), तो स्टैटिक रीजन हाथ से सेट करना पड़ता है।
- बैकग्राउंड टैब्स में Chrome टाइमर्स को ~1 s तक थ्रॉटल कर देता है, जिसका असर फ्रीज़ पर पड़ता है।

### डेवलपमेंट

Node 22+ चाहिए। कोई डिपेंडेंसी नहीं।

```bash
npm test         # engine tests
npm run build    # generates _locales/ and dist/*.zip + dist/*.crx
```

अनुवाद `scripts/i18n.mjs` में रहते हैं, जो `_locales/` जनरेट करता है। बिल्ड `.crx` को `~/.wasm-cheat-engine/key.pem` (या `CRX_KEY` में दिए पाथ) से साइन करता है और अगर कोई की मौजूद नहीं है तो नई बना देता है। की एक्सटेंशन फ़ोल्डर के **बाहर** रहनी चाहिए (उसके अंदर `.pem` फ़ाइलें होने पर Chrome शिकायत करता है)। **इसे सुरक्षित रखें**: एक्सटेंशन ID इसी से बनती है।

मैनुअल टेस्ट पेज (`python3 -m http.server -d test 8000`):
- `test/index.html`: पेज पर ही wasm
- `test/worker.html`: Web Worker के अंदर wasm (मॉड्यूल worker के लिए `?module`)
- `test/worker-csp.html`: वही, एक ऐसी CSP के साथ जो `blob:` workers की इजाज़त नहीं देती (गेम को काम करते रहना चाहिए)

### क्रेडिट्स

आइडिया, नाम और वर्कफ़्लो [Cheat Engine](https://www.cheatengine.org/) से आए हैं, जो Eric Heijnen ("Dark Byte") द्वारा बनाया गया क्लासिक ओपन सोर्स मेमोरी स्कैनर है ([GitHub](https://github.com/cheat-engine/cheat-engine))। पहला और अगला स्कैन, फ्रीज़ की हुई वैल्यूज़ वाली एड्रेस टेबल और रीस्कैन वाला पॉइंटर स्कैन, ये सब Cheat Engine के तरीके को ही फ़ॉलो करते हैं, WebAssembly के लिए ढाले गए रूप में। Wasm Cheat Engine एक स्वतंत्र प्रोजेक्ट है, Cheat Engine से जुड़ा या उसके द्वारा समर्थित नहीं है, और उसके साथ कोई कोड शेयर नहीं करता।

### प्राइवेसी

एक्सटेंशन कोई डेटा इकट्ठा नहीं करता, कोई नेटवर्क रिक्वेस्ट नहीं करता और कोई रिमोट कोड लोड नहीं करता। [PRIVACY.md](PRIVACY.md) देखें।

### लाइसेंस

[MIT](LICENSE): इसे खुलकर इस्तेमाल, बदलाव और फिर से डिस्ट्रिब्यूट करें, कमर्शियल रूप से भी, बशर्ते आप कॉपियों और डेरिवेटिव कामों में कॉपीराइट नोटिस (लेखक का क्रेडिट) बनाए रखें।

### डिस्क्लेमर

इसे सिंगल-प्लेयर गेम्स में या अपने खुद के प्रोजेक्ट्स में इस्तेमाल करें। ऑनलाइन गेम्स में मेमोरी बदलना गेम की सर्विस की शर्तों का उल्लंघन हो सकता है।
