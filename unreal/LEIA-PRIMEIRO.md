# Versão Unreal: passagem para o chat no PC

Este arquivo é para o Claude que vai continuar o trabalho no PC do usuário. Responda em português, de forma curta.

## O que o usuário quer
- O jogo de beach tennis bem mais realista, em gráficos e em movimentos, rodando direto no PC com Unreal Engine 5.
- Ele não quer mexer em nada sozinho: faça por código e linha de comando tudo o que der. Peça só o que depende dele (conta da Epic, permissões, vídeos).
- Ele orienta o visual por fotos: mostre capturas de tela e diga sempre o que foi e o que não foi testado.
- O jogo do navegador (`src/`) continua existindo. Não mude nem quebre nada fora de `unreal/`.

## Situação
Nada da versão Unreal foi feito ainda; só a conversa e este arquivo. Ainda não se sabe a configuração do PC nem se a Unreal está instalada.

## Primeiros passos
1. Verificar placa de vídeo, RAM, espaço livre, Unreal e Visual Studio (C++). Se a máquina não aguentar, dizer isso antes de instalar qualquer coisa.
2. Pedir autorização antes de baixar e instalar programas grandes.
3. Criar o projeto C++ em `unreal/`, com `.gitignore` (Binaries, Intermediate, Saved, DerivedDataCache) e Git LFS para arquivos grandes.
4. Compilar e abrir uma cena simples antes de seguir.

## Demo proposta (sugestão do Claude, ainda sem confirmação do usuário)
Uma quadra, quatro atletas, dupla, com saque, curta, defesa, lob e smash. Carreira, cidade e online só depois.
- Visual: MetaHuman, Lumen, tecido simulado, areia que marca e levanta.
- Movimento: captura (inclusive a partir de vídeo) com Motion Matching. É a parte mais difícil; as poses por código do jogo atual servem só de referência.

## Onde está cada coisa no jogo atual
| Assunto | Arquivo |
|---|---|
| Medidas, golpes, atributos e jogadores | `src/game/00-base.ts` |
| Física, alcance e golpes | `src/game/10-fisica.ts` |
| Movimento da bola | `src/game/17-bola.ts` |
| CPU | `src/game/16-ia.ts` |
| Controles | `src/game/12-controles.ts` |
| Poses e animação | `src/game/04-poses.ts`, `src/game/18-animacao.ts` |
| Carreira | `src/game/14-carreira.ts` |
| Vozes e gritos | `public/assets/voz/`, `ferramentas/vozes/` |

As distâncias estão em metros (Unreal usa centímetros), com y para cima e a rede em z = 0. Valores em `C`: meia quadra 8 m, meia largura 4 m na dupla e 2,25 m na simples, rede 1,70 m, raio da bola 3,5 cm. A simulação usa passo fixo de 1/120 s.

`npm run build:sim` gera a versão sem tela, útil para comparar a física em C++ com a original.

## Movimentos que o usuário já orientou
- Espera: mão dominante embaixo no cabo, a outra no coração da raquete, raquete em pé, à frente e centralizada, braços sem cruzar.
- Curtas e lob na frente: entra a perna contrária à bola, no forehand e no backhand, com o corpo acompanhando; se a bola estiver fora do alcance, a chegada é mais quebrada.
- Smash: mão livre apontando a bola com a palma para cima, raquete em pé ao lado da cabeça, tronco inclinado para trás.
- Canhotos são o espelho exato.
- 1ª pessoa: olhos na altura do jogador, sem balançar a tela, sem entrar no corpo, raquete afastada, FOV 95°.

## Cuidados
- Nomes de jogadores e marcas ficam com uma letra trocada. Não copiar o rosto de atletas reais sem autorização.
- Nunca colocar chaves secretas no código.
