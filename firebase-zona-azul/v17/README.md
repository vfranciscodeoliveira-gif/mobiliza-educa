# Zona Azul 360 — V17: integração Firebase em homologação

O projeto público **zona-azul-digital** permanece no Spark. Não houve alteração de plano, publicação, regras ou cadastros existentes. A V17 usa exclusivamente o projeto fictício **demo-zona-azul-v17** no Emulator Suite; somente quatro cartões fictícios são aceitos. O adaptador cloud está preparado para um projeto de homologação separado com prefixo za17-homolog-, mas não deve ser implantado enquanto não houver aprovação de infraestrutura. A implantação de Cloud Functions exige Blaze. O emulador local não exige Blaze.

## Atalho de operação (Windows)

O arquivo Executar-V17.ps1 automatiza as etapas abaixo e reaproveita Java 25 e Firebase CLI da instalação V10:

```powershell
cd "C:\MobilizaEduca\mobiliza-educa-v10"
git pull origin main
powershell -ExecutionPolicy Bypass -File ".\firebase-zona-azul\v17\Executar-V17.ps1" -Modo Testar
```

Se o teste terminar com PASS, execute o mesmo comando com `-Modo Iniciar`. Em outro PowerShell na raiz do projeto, execute com `-Modo Contas`. Nenhum modo publica em Firebase.

## 1. Atualizar e testar o núcleo (PowerShell)

```powershell
cd "C:\MobilizaEduca\mobiliza-educa-v10"
git pull origin main
cd firebase-zona-azul\v17
node --test functions/core.test.mjs
```

Os testes não precisam de Java ou instalações adicionais. Para iniciar o emulador completo, use Node compatível com Firebase CLI e Java 25+ conforme a instalação anterior. Se necessário reconfigure JAVA_HOME na sessão PowerShell:

```powershell
$jdk = Get-ChildItem "C:\MobilizaEduca\Java25" -Directory -Filter "jdk-25*" | Select-Object -First 1
$env:JAVA_HOME = $jdk.FullName
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
java -version
npm.cmd install --prefix functions
$env:GCLOUD_PROJECT = "demo-zona-azul-v17"
npx.cmd firebase emulators:exec --project demo-zona-azul-v17 --config firebase.json --only auth,firestore,functions "node functions/integration.test.mjs"
```

O teste exercita a autenticação, Functions, Firestore e regras do emulador. Se falhar, envie o resultado; não publique.

## 2. Abrir a aplicação (terminal 1)

Ainda na pasta v17, com Java e npm já preparados:

```powershell
npx.cmd firebase emulators:start --project demo-zona-azul-v17 --config firebase.json --only auth,firestore,functions,hosting
```

Mantenha o terminal aberto. Abra **http://127.0.0.1:5100/** no mesmo computador. A interface depende de carregar os módulos Firebase da CDN pública. O emulador é intencionalmente restrito ao loopback (sem acesso de celular remoto).

## 3. Criar contas de equipe fictícias (terminal 2)

Abra outro PowerShell e execute:

```powershell
cd "C:\MobilizaEduca\mobiliza-educa-v10\firebase-zona-azul\v17"
$env:GCLOUD_PROJECT = "demo-zona-azul-v17"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9199"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8180"
node functions/seed-emulador.mjs
```

O terminal mostrará dois e-mails fictícios e senhas aleatórias de teste. Não são contas nem senhas oficiais. Entre como gestor (Equipe SEMOB), ative a homologação, saia da tela e selecione Motorista. Perfis são definidos pelo Firebase Authentication mais autorização ativa no Firestore, não pelo usuário. O motorista mantém a identidade anônima neste navegador para recuperar registros; a equipe encerra a sessão ao sair/trocar para motorista.

## 4. Roteiro de reentrada

1. Motorista: registre TST0A02, quadra A; veja o cronômetro de 15 min.
2. Encerre. Tentar novamente não cria outro prazo.
3. Entre com a conta de fiscal. Consulte TST0A02. Simule observação presencial de saída, marque a confirmação e pressione **Confirmar saída e liberar novo registro**. Essa declaração é realizada exclusivamente por fiscal autorizado, gravada com horário de servidor e auditoria. Não é uma prova de deslocamento gerada pelo sistema.
4. Volte a Motorista no mesmo navegador; digite o cartão e recupere o registro. Selecione **Registrar novo estacionamento**, indique a nova quadra e confirme a chegada. A autorização do ciclo anterior é consumida atomicamente e o histórico preservado.
5. O encerramento, o fim do prazo e a declaração de compra não geram liberação automática. Um clique antigo não altera o novo ciclo. Nesta etapa, outro dispositivo/identidade não pode recuperar nem assumir a autorização do motorista anterior. Recuperação de identidade é requisito da fase oficial.
6. Gestão: confira registros, encerramentos, consultas e saídas verificadas. Suspenda para bloquear novas operações.

Somente amostras TST0001, TST0A02, TST0B03, TST0C04. Ao fotografar cartão fictício, a leitura sugere caracteres; confirme manualmente. Não fotografe placas reais. A liberação de saída usa a avaliação humana, sem GPS obrigatório, fotos armazenadas ou autuação automática.

## Segurança, limites e publicação

- A página local usa autenticação Firebase anônima para motorista e e-mail/senha para a equipe; Functions recebe tokens e verifica papel + documento ativo a cada operação. Todo acesso Firestore direto é negado neste projeto isolado, inclusive ao gestor. As regras **não devem ser publicadas no projeto público**.
- O projeto cloud de homologação, caso aprovado, teria App Check obrigatório e chave HMAC em Secret Manager. A validação aceita somente os quatro cartões de teste. Nenhum botão pode liberar placas reais.
- O servidor guarda referências HMAC de placas, nunca texto da placa em registros/auditoria. Documentos de autorização têm UID individual em área privada. Prazos e ações são server-side; a contagem mostrada é referência, não autorização.
- A V17 não foi implantada em Firebase real. Ainda faltam validação do procedimento de verificação presencial/novo estacionamento, mecanismos antifraude/posse da placa e recuperação segura, retenção e descarte, privacidade e revisão de custos e integração em celular. A operação oficial não está implementada, nem o cliente do guia público alterado.
- Se SEMOB decidir continuar em Spark, será necessária outra arquitetura de servidor seguro, ou aprovação posterior do Blaze; não trocar por uma regra aberta de Firestore. Não há cobrança autorizada nesta entrega.

Documentação: https://firebase.google.com/docs/functions/get-started?hl=pt-BR ; https://firebase.google.com/docs/app-check/cloud-functions?hl=pt-BR ; https://firebase.google.com/docs/auth/admin/custom-claims?hl=pt-BR .
