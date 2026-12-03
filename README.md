<p align="center">
  <img src="icons/icon128.png" width="96" alt="Wasm Cheat Engine" />
</p>

<h1 align="center">Wasm Cheat Engine</h1>

<p align="center">
  Um <i>Cheat Engine</i> para jogos WebAssembly, direto no Chrome.<br />
  Busca valores na memória, filtra, edita e congela. Funciona inclusive em jogos que rodam o wasm dentro de Web Workers.
</p>

---

## O que é

Muitos jogos de navegador são compilados para **WebAssembly** (Emscripten, Unity WebGL, Godot, Rust, ports de jogos clássicos...). Todo o estado do jogo, como vida, ouro, munição e posição, fica numa única `WebAssembly.Memory`: um bloco linear de bytes, igual à memória de um processo nativo.

A Wasm Cheat Engine dá acesso a essa memória com o fluxo clássico do Cheat Engine:

1. **Busca** um valor que tu vê na tela (ex.: 150 de ouro)
2. **Muda** o valor no jogo (gasta ou ganha ouro)
3. **Refina** a busca com o valor novo até sobrar só o endereço certo
4. **Edita** ou **congela** o valor

Tudo num painel lateral do Chrome, sem DevTools, sem baixar o jogo e sem modificar nenhum arquivo.

## Funcionalidades

- **Captura automática das memórias wasm** da página, de iframes e de Web Workers
- **10 tipos de valor**: Int8, UInt8, Int16, UInt16, Int32, UInt32, Int64, UInt64, Float e Double
- **Primeira busca**: valor exato, maior que, menor que, entre, ou **valor inicial desconhecido**
- **Próximas buscas**: exato, maior, menor, entre, aumentou, diminuiu, aumentou em X, diminuiu em X, mudou, não mudou
- **Desfazer** a última busca e **cancelar** uma busca em andamento (com barra de progresso)
- **Busca alinhada ou byte a byte**, para valores desalinhados
- **Float com arredondamento** igual ao CE: `100` casa com 99,5–100,5 e `1.25` com 1,245–1,255
- **Tabela de endereços** com descrição, edição de valor e tipo, e **freeze com intervalo configurável** por linha (em ms, ou `0` para aplicar a cada frame)
- **Visualizador hex** da memória, destacando os bytes que mudaram
- **Tabela salva por site**, com exportação e importação em JSON
- Inteiros aceitam hex (`0xFF`) e dão a volta no range na escrita (`-1` em UInt8 vira 255)

## Por que a injeção em Web Workers importa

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
- **A busca roda dentro do worker**, sem copiar a memória do jogo (centenas de MB) para a página.
- **Zero configuração**: não precisa saber se o jogo usa worker. As memórias aparecem no seletor como `worker <script>: ...`.

## Instalação

Baixe a versão mais recente na página de [Releases](https://github.com/samuel-ifrs/wasm-cheatengine/releases).

### Opção 1: ZIP (recomendado)

1. Baixe o `wasm-cheat-engine-<versão>.zip` e **descompacte** numa pasta
2. Abra `chrome://extensions` e ative o **Modo do desenvolvedor** (canto superior direito)
3. Clique em **Carregar sem compactação** e escolha a pasta descompactada

### Opção 2: CRX

1. Baixe o `wasm-cheat-engine-<versão>.crx`
2. Abra `chrome://extensions` com o **Modo do desenvolvedor** ativo
3. **Arraste** o arquivo `.crx` para a página

> No Windows e no macOS, o Chrome costuma bloquear ou desativar extensões `.crx` que não vêm da Chrome Web Store. Se isso acontecer, use o ZIP.

### Do código-fonte

```bash
git clone https://github.com/samuel-ifrs/wasm-cheatengine.git
```

E carregue a pasta do repositório em **Carregar sem compactação**.

## Como usar

1. Abra o jogo e clique no ícone da extensão. O painel lateral abre ao lado.
2. Escolha a memória no seletor do topo. Normalmente é a maior.
3. Escolha o **tipo** (Int32 é o mais comum para contadores, Float para vida e posição) e faça a **Primeira busca**.
4. Mude o valor no jogo e faça a **Próxima busca** com o valor novo, ou com "aumentou" ou "diminuiu" se tu não souber o número exato.
5. Quando sobrarem poucos resultados, dê **duplo clique** para mandar para a tabela de endereços.
6. Na tabela, edite o valor (Enter grava) ou marque ❄ para congelar.

> A extensão precisa estar ativa **antes** de o jogo carregar o wasm. Se a página já estava aberta quando tu instalou, recarregue.

**Dicas**
- Não sabe o valor (ex.: barra de vida sem número)? Use **Valor inicial desconhecido** e depois "diminuiu" ou "não mudou" a cada ação.
- Valores com casas decimais na tela costumam ser **Float**. Contadores e dinheiro, **Int32**.
- No freeze, `ms` é o intervalo de reaplicação: `100` está bom para a maioria dos casos, e `0` aplica a cada frame.

## Como funciona por dentro

```
src/inject/engine.js   MAIN world, document_start: intercepta WebAssembly.Memory/Instance/
                       instantiate(Streaming)/exports e Worker; busca, escrita e freeze;
                       roteador entre a página e os workers
src/inject/bridge.js   isolated world: ponte chrome.runtime <-> engine (CustomEvent/JSON)
src/panel/*            side panel (interface)
src/background.js      abre o side panel no clique do ícone
```

- Até 2 milhões de resultados ficam numa lista (endereço + valor anterior). Acima disso viram um **bitset + snapshot** da memória, o que permite "valor desconhecido" em memórias grandes (Unity de 1–2 GB).
- A busca roda em blocos e cede a thread a cada ~30 ms, então o jogo não trava e dá para cancelar. Uma memória de 256 MB alinhada leva cerca de 250 ms.
- Cada iframe tem o seu engine, o que cobre jogos embutidos (itch.io e afins).

## Limitações

- Workers que a própria página cria a partir de `blob:`/`data:`, `SharedWorker` e Service Workers não são instrumentados.
- Se o CSP do site proibir workers `blob:`, o worker sobe sem instrumentação. O jogo continua funcionando, só que sem a extensão.
- memory64 (memórias maiores que 4 GB) não é suportado.
- Em aba em segundo plano, o Chrome limita timers a ~1 s, o que afeta o freeze.

## Desenvolvimento

Requer Node 22+. Não há dependências.

```bash
npm test         # testes do engine
npm run build    # gera dist/*.zip e dist/*.crx
```

O build assina o `.crx` com `key.pem` (ou o caminho em `CRX_KEY`). Se a chave não existir, uma nova é gerada. **Guarde a `key.pem`**: o ID da extensão é derivado dela, e ela nunca deve ir para o repositório (já está no `.gitignore`).

Páginas para teste manual (`python3 -m http.server -d test 8000`):
- `test/index.html`: wasm na própria página
- `test/worker.html`: wasm dentro de um Web Worker (`?module` para worker do tipo module)

## Aviso

Use em jogos single-player ou nos teus próprios projetos. Alterar memória em jogos online pode violar os termos de uso do jogo.
