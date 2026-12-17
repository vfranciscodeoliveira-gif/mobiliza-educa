# Zona Azul 360 — V16 | homologação isolada

**Não é a operação oficial.** Não registre placas de veículos reais. A V15 permanece intacta; nenhum cadastro ou regra do Firestore foi alterado. Esta versão acrescenta somente um módulo local de homologação e um adaptador Cloud Functions bloqueado. A página hospedada, se publicada posteriormente, mostrará apenas a indisponibilidade da operação oficial.

## Executar no Windows

No PowerShell, a partir do clone do projeto:

```powershell
cd "C:\MobilizaEduca\mobiliza-educa-v10"
git pull origin main
cd firebase-zona-azul\v16
node --test core.test.mjs http.test.mjs
node servidor-local.mjs
```

Abra http://127.0.0.1:8160/operacao16.html no mesmo computador. Não é necessário instalar dependências, Java ou emulador. Não use um endereço de rede: o servidor foi deliberadamente limitado a 127.0.0.1. Não é um serviço para celular remoto. Encerrar o processo com Ctrl+C apaga todos os dados de homologação em memória. Se a porta estiver ocupada, defina `$env:ZA16_PORT="8161"` e use o endereço mostrado.

## Roteiro

1. Motorista: digite TST0001 (formato antigo) ou TST0A02 (formato Mercosul), somente amostras expressamente indicadas; selecione quadra e confirme caracteres. As amostras não devem ser associadas a veículos reais.
2. Registre chegada: confira horário confirmado, limite e cronômetro de referência.
3. Fiscalização: selecione o perfil fictício, digite a mesma amostra, confira os caracteres e consulte. O resultado mostra dados da mesma sessão do servidor; a auditoria é atômica, inclusive sem resultado.
4. Gestão: confira totais agregados. Suspender bloqueia novas operações e a reativação preserva os registros.
5. Motorista: volte ao perfil, recupere o registro, declare aquisição do cartão durante o prazo (declaração não verifica compra), encerre e tente registrar novamente. Não há renovação.
6. Fotografia opcional: somente cartão fictício impresso; OCR local tenta as amostras exatas, sem autocorreção, sem enviar a foto ao servidor. Revise e confirme o texto. Se a leitura não funcionar, digite manualmente. O mecanismo OCR pode precisar carregar bibliotecas do CDN; a integração de câmera não foi validada em aparelho nesta versão.
7. Para novo caso, utilize TST0B03 ou TST0C04. Não use outra placa, nem tente reiniciar o prazo. A mesma amostra só recebe um início por execução.

## O que está preparado para a fase oficial

- Núcleo independente com validação de formatos brasileiros, identificação de placa por HMAC (sem guardar o texto da placa), transações atômicas, início no relógio do servidor e prazo de referência de 15 minutos. Somente o proprietário da sessão recebe seu registro. Outra identidade recebe resposta genérica.
- Adaptador Firebase Admin/Functions V2, App Check obrigatório, identidade Firebase exigida, papéis de equipe com claim e autorização independente em `za16_agentes`, IDs de agente derivados por HMAC, auditoria e indicadores agregados. A trava de código `LIBERACAO_OFICIAL=false` rejeita toda chamada independentemente da configuração do banco.
- Os documentos internos usam prefixo `za16_`. Não abrir as regras de Firestore para estas coleções. O Admin SDK opera no servidor e precisa de IAM restrito. A autorização não reaproveita implicitamente as contas do piloto.
- Não existe, nesta entrega, cliente oficial com autenticação anônima, tela de login de fiscais reais ou fluxo de emissão/revogação de papéis para V16. O seletor de perfis existe **somente** na homologação local. Não publicar a função nem remover a trava para experimentar. As dependências Firebase foram declaradas, mas o adaptador não foi executado no ambiente Firebase.

## Portões para liberar operação oficial (a decidir)

- SEMOB valida formalmente a finalidade, o prazo de referência, o procedimento fiscal, a diferença entre declaração de chegada e compra efetiva, e a política de reentrada. A trava anti-reinício atual é deliberadamente conservadora (sem reentrada no mesmo ciclo de dados); não é uma política de produção aprovada.
- Definir como evitar registro indevido de placa alheia, recuperação de conta/dispositivo, disputas, abuso, encerramentos e novo estacionamento legítimo. HMAC e App Check não provam posse de veículo nem impedem toda fraude.
- Definir finalidade, transparência, retenção e descarte seguros, acesso e auditoria com responsável pelo tratamento de dados. Não há política de retenção oficial nem expurgo automático nesta entrega.
- Confirmar plano Firebase, região junto da base atual, custos e limites. Configurar segredos, IAM, autenticação, App Check, contas individuais e processo de revogação; implementar o cliente oficial, testes de autorização e de integração em projeto não produtivo e testes em celulares.
- Homologar ponta a ponta, validar segurança/privacidade e contingência sem internet antes de qualquer ativação oficial. A ausência de registro ou o fim do prazo não desencadeiam autuações automáticas.

## Testes

`node --test core.test.mjs http.test.mjs` valida formatos, confirmação, concorrência, relógio, expiração, encerramento, imutabilidade, perfis, auditoria, limites, suspensão, bloqueio oficial e fluxo HTTP real local. Testes não equivalem à homologação do Firebase ou da câmera em dispositivo real.
