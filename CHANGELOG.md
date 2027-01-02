# Versões do Salém Flow

Cada atualização publicada ganha um número e fica registrada aqui com o commit correspondente. A versão aparece na tela de login e no menu do usuário.
Para voltar a uma versão: `git checkout <commit>` (ou peça ao Claude: "voltar para a v1.2").

## v1.26 (commit 4ccbcc9)
- Nova aba "Análises" dentro da Gestão, só para o administrador (a Gestão ganhou as abas Resumo e Análises; o Resumo continua igual).
- Cartões: vendas do mês até hoje e dos últimos 7 dias com ▲/▼ contra o período anterior, ticket médio, % de cancelados e valor a receber.
- Gráficos: vendas por dia (30 dias), por semana, por mês, média por dia da semana, pedidos por horário; proporções de entrega/retirada, canal, pagamento e clientes novos x que voltaram; entregas por entregador e itens mais pedidos.
- Desenhado no próprio sistema (sem biblioteca externa) e usa os dados que a tela já carrega: não aumenta o consumo do Supabase.
- Novo teste da aba (tests/analises.js, com dados simulados).

## v1.25 (commit b0630f1)
- Corrigido: no painel da TV aberto pelo link (sem login), clicar num pedido dava vários avisos vermelhos "Cannot read properties of undefined (reading 'name')", porque tentava abrir a ficha completa, que precisa de usuário logado.
- Agora o clique abre uma janelinha só de leitura (pedido, tipo, data/horário, situação, itens, montagem e foto), sem dados do cliente. Fecha no botão ou sozinha em 30 s. Quem está logado continua abrindo a ficha completa.
- Novo teste do painel da TV sem login (tests/tv-only.js).

## v1.24 (commit e37bbf2)
- Botão "Apagar pedido (teste)" no pedido aberto, só para o administrador, para limpar pedidos de teste sem precisar mexer no banco. Pede para digitar o número do pedido; avisa se a ficha já saiu embaixo e se o pedido consta como pago; bloqueia pedido que movimentou estoque (usar "Cancelar pedido", que devolve o estoque). Cada pedido apagado fica registrado no log geral (quem, cliente e valor).
- Para pedido de cliente de verdade continua valendo "Cancelar pedido".
- Novo teste da exclusão (visibilidade só do admin, número errado, cancelar, estoque, log).

## v1.23 (commit 9919d7e)
- Corrigido: editar um pedido que já estava com a produção e marcar "Não passa pela produção" só guardava a marcação; o pedido continuava na produção e a estação de baixo reimprimia a ficha como "Pedido alterado". Agora o pedido sai da produção na hora e vai direto para retirada/entrega, com "Sem produção" no histórico (e baixa de estoque dos itens do atendimento, se houver).
- A impressora de baixo imprime o aviso "NÃO PRODUZIR – Não passa pela produção. Descarte a ficha antiga e retire do quadro" (só se a ficha original já tinha saído). Vale também para o botão "Sem produção" do atendimento. A tela da produção recebe notificação com som.
- Pop-up de confirmação "Tirar da produção?" para quem edita, antes de salvar (Cancelar mantém o formulário aberto). Não aparece em edição comum.
- Novos testes: edição pela tela (cancelar/confirmar/edição comum) e aviso da estação.

## v1.22 (commit 193e637)
- A produção não clica mais, então as etapas "Aguardando produção", "Em produção", "Finalizado" e "Pronto para subir" nunca se moviam. Agora tudo que está com a produção e ainda não foi recebido aparece como uma coisa só: **"Na produção"**.
- Tela de Pedidos: os grupos Liberados, Em produção, Finalizados e Prontos para subir viraram um grupo "Na produção". O filtro de status ganhou "Na produção" e perdeu as opções que ficavam vazias.
- Fila de produção: duas colunas, "Na produção" e "Problemas e bloqueios".
- Painel da TV: uma coluna só, "Na produção", com os cartões em 3 colunas.
- Gestão: "Na produção", "Tempo até receber" (da liberação até "Recebi da produção"), "Recebidos da produção" e "Tempo médio das entregas" no lugar dos indicadores que dependiam de cliques da produção.
- A etiqueta do pedido mostra "Na produção" nesses estados; "Aguardando material" continua separado.
- Teste do item avulso estabilizado (pausa curta); novos testes da TV, da Gestão e do filtro.

## v1.21 (commit 0b0c9bc)
- Muito menos consumo do Supabase (limite de 5 GB/mês do plano grátis): a conferência de segurança de 20 s agora só pergunta "mudou alguma coisa?" (resposta de poucos bytes) e baixa só os registros alterados. A tabela inteira só é baixada quando algo foi apagado ou a cada 30 min, por garantia. A atualização imediata (tempo real) não mudou.
- Estimativa: de ~110 MB/dia para ~14 MB/dia com as duas telas abertas.
- Histórico por entregador: na tela "Entregadores" (admin e atendimento), clicar no nome abre as entregas dele (pedido, cliente, endereço, saída, entrega, tempo, situação), com filtro de período (hoje, 7 dias, 30 dias, tudo).
- Novos testes: tests/adapter-sync.js (tempo real, queda do socket, rajadas, erros de rede, evento repetido) e tests/adapter-stress.js (teste pesado, 6 telas). O teste pesado achou e corrigiu um caso raro em que um pedido novo podia chegar sem o aviso de impressão.
- Observação: alteração feita direto por SQL no Supabase precisa também atualizar o campo updated_at; senão a tela só pega pela conferência completa de 30 min (o tempo real avisa na hora).

## v1.20 (commit 619212e)
- O sistema passa a falar DIRETO com o Supabase (não gasta mais o limite diário do Cloudflare). O túnel do próprio site (functions/sb) continua existindo só como reserva: se a rede bloquear o supabase.co, a página troca sozinha para o túnel e recarrega uma vez; depois de 12 h volta a tentar o direto.
- Como o limite do Cloudflare deixou de ser problema, a conferência de segurança volta a 20 s em todas as tabelas, também com a tela escondida (igual à v1.19 e anteriores).
- A chave de login salva no navegador foi mantida (sb-<site>-auth-token), então ninguém precisa entrar de novo.
- Novo teste: tests/adapter-route.js (rota direta, queda para o túnel, retorno ao direto).

## v1.19.1 (commit b72ad2b)
- Menos consumo do limite diário do Cloudflare (aviso de 75%): os pedidos continuam conferidos a cada 20 s, igual a antes, e o tempo real não mudou. As demais tabelas (clientes, produtos, usuários, estoque, log etc.), que já avisam sozinhas pelo tempo real, passam a ter a conferência de segurança a cada 5 min e só com a tela visível. Estimativa: de ~75-100 mil para ~15-20 mil requisições por dia.

## v1.19 (commit d092802)
- Produção sem cliques: saem "Iniciar produção" e "Pronto para subir". A ficha continua saindo na impressora ao liberar e o pedido continua na fila/TV.
- Atendimento: um único botão "Recebi da produção" (aba Receber e no pedido) leva o pedido direto para "Aguardando retirada ou entrega". A baixa de estoque, quando houver ficha técnica, acontece nesse momento.
- Aba Receber lista todos os pedidos que estão na produção, por prazo; a bolinha avisa quando chega pedido novo.
- Sem alertas de "parado há X min" para pedidos aguardando a produção (a produção não registra mais andamento).
- "Registrar divergência" continua disponível para o atendimento quando o que chegou está errado.
- Novo pedido sem produtos cadastrados: a linha do item já abre pronta para digitar (sai a mensagem "Nenhum produto cadastrado"). O botão passa a se chamar "+ Outro item".
- Sugestões ao digitar o nome do item: aparecem os itens já vendidos (mais usados primeiro, com o último preço). Ao escolher um, o preço e a descrição do último pedido são preenchidos e podem ser alterados. Não precisa cadastrar produto.

## v1.18 (commit 693b163)
- Horário: botões "Manhã" e "Tarde" (para quem não tem horário específico), ao lado de "Sem horário" e do horário combinado. Aparecem na ficha, no detalhe, nas listas e no filtro de horário; o prazo de atraso considera manhã até 12:00 e tarde até 18:00.
- Painel da TV: mostra manhã/tarde (requer atualizar a função tv_feed no Supabase com o campo "period").

## v1.17.2 (commit f0e1cda)
- Formulário: o tipo abre em "Entrega" e a opção "Venda imediata" sai do formulário (pedidos antigos desse tipo continuam sendo exibidos e editáveis).

## v1.17.1 (commit 210d826)
- Formulário: o canal já abre em WhatsApp (menos 1 toque no caso mais comum).
- Formulário: a situação do pagamento abre sem nada marcado e é obrigatória para liberar o pedido ("Falta: marcar a situação do pagamento"), para não passar batido. Rascunho sem escolha é salvo como pendente.

## v1.17 (commit cd7606c)
- Pagamento "Sinal pago" abre o campo "Falta receber (R$)", obrigatório; a ficha, o cartão do entregador e a lista mostram "FALTA RECEBER: R$ valor" (e não mais o texto genérico de cobrar o restante).
- Formas de pagamento no formulário: só Pix, Dinheiro e Cartão (pedidos antigos com Transferência/Outro continuam exibindo a forma original).
- Formulário: observação de montagem, observação interna e foto de referência passam para logo abaixo dos Produtos (antes do Cartão).

## v1.16 (commit 0bd3302)
- Formulário de novo pedido mais rápido (computador e celular), com todos os campos mantidos:
  - Canal, tipo, forma e situação do pagamento, cartão, urgente e "não passa pela produção" viram botões de 1 toque.
  - Data com Hoje / Amanhã / Outra data; horário com "Sem horário" ao lado.
  - Entrega: "Outra pessoa recebe" já abre com os campos do destinatário (presente); "Ele mesmo recebe" recolhe e limpa o destinatário. Na retirada, "+ Outra pessoa retira".
  - Observação da entrega/retirada, observação de montagem, observação interna, fotos, taxa (fora da entrega) e desconto ficam recolhidos atrás de botões "+ Adicionar"; abrem sozinhos quando já têm conteúdo.
  - Rodapé fixo com total e botões também no computador.

## v1.15 (commit 4633420)
- Novo campo "Observação da entrega" (ou "da retirada") no pedido, separado do nome do destinatário. Sai na ficha logo abaixo do destinatário, em negrito e dentro de uma caixa; aparece no detalhe do pedido, no cartão do entregador e no texto copiado.

## v1.14.1 (commit b7fe957)
- Ficha: a linha de pagamento pendente passa de "A RECEBER: R$ valor" para "FALTA RECEBER: R$ valor".

## v1.14 (commit c3f11c1)
- Bolinha de novidade nas abas operacionais (Pedidos, Produção, Receber, Entregas e retiradas, Minhas entregas): aparece quando outra pessoa cria ou muda um pedido daquela aba e some ao abrir a aba. Não aparece para o que a própria pessoa fez nem na aba que já está aberta; sem som. A marcação de "visto" é por usuário, neste navegador.
- Ficha: pagamento pendente (retirada ou entrega) mostra "A RECEBER: R$ valor total" em destaque, numa caixa. Pedido pago continua "PAGO"; sinal pago continua "SINAL PAGO - COBRAR O RESTANTE".

## v1.13.2 (commit e23d26d)
- Ficha impressa: volta ao reforço de 0,3 px da v1.13 (o de 0,6 px da v1.13.1 foi desfeito). Resto idêntico à v1.13.

## v1.13.1 (commit 5ab271a)
- Ficha impressa: reforço das letras de peso normal sobe de 0,3 px para 0,6 px.

## v1.13 (commit 785eaaa)
- Login: Enter no campo de usuário passa para a senha; Enter na senha entra no sistema.
- Cadastro de usuário/entregador: só o administrador cadastra (mensagem clara para os outros) e, se a gravação falhar depois de criar o acesso, o aviso diz exatamente o que aconteceu.
- Ficha impressa: textos de peso normal (detalhe do item, montagem, remetente, fones, obs. e rodapé) com reforço leve de 0,3 px; rodapé de 10 para 11 px.

## v1.12 (commit bbdaba2)
- Celular (telas até 700 px; o computador não muda): lista de pedidos abre em "Hoje" com os filtros recolhidos atrás do botão "Filtros (n)".
- Celular: no formulário de novo pedido, o total e os botões ficam fixos no rodapé; tocar em "Faltam N item(ns)" leva à lista do que falta.
- Celular: avisos aparecem no alto, sem cobrir os botões de baixo.
- Celular: no detalhe do pedido, rótulo acima do valor (some a colisão de "Entrega/retirada").

## v1.11 (commit 40b8076)
- Sem "Resp.: nome" nos cartões da produção. No detalhe do pedido, "Responsável" aparece só para o administrador (o nome continua gravado no histórico e na auditoria).
- O botão "Trocar usuário" do menu do nome passa a se chamar "Sair do sistema".

## v1.10 (commit 7d0109c)
- Retirada em 1 clique: "Retirada confirmada" conclui direto, registrando o nome de "Quem retira" (ou o cliente). Novo botão "Retirada por outra pessoa" pergunta o nome.
- Ficha na liberação: com a estação de cima ligada, não abre mais o pop-up; mostra só um aviso curto de que a ficha foi enviada. Sem a estação (ou pedido que não passa pela produção), o pop-up abre como antes.
- Estação de cima também reimprime a ficha quando o pedido é alterado.

## v1.9 (commit f99aecd)
- Entrega em 1 clique: "Confirmar entrega" (atendimento) e "Entreguei" (entregador) concluem direto, registrando o destinatário do pedido como quem recebeu.
- Novo botão "Entregue a outra pessoa" ao lado, que pergunta o nome de quem recebeu.

## v1.8 (commit e273657)
- Recebimento em 1 clique: botão "Confirmar recebimento" no pedido que subiu, sem janela e sem caixas de conferência (o cartão passa a valer como conferido).
- "Registrar divergência" fica no detalhe do pedido, para quando algo estiver errado.
- Na aba Receber, o botão do número vira "Confirmar pelo número" e também recebe direto.

## v1.7 (commit 153e0e9)
- Volta ao túnel /sb (igual à v1.5 na conexão). Medição: túnel ~70 ms mais rápido e mais estável que o direto.

## v1.6 (commit 41c77fb)
- Conexão direta com o Supabase (caminho mais rápido). O túnel /sb continua no projeto, sem uso, caso a rede volte a bloquear.

## v1.5 (commit 8e3ab11)
- Sem "Aceitar na fila": o pedido liberado já entra em "Aguardando produção".
- Ficha de baixo sai na liberação do pedido; pendentes das últimas 24 h saem quando o computador volta; reimpressão se o pedido for alterado; aviso impresso de cancelamento.
- Aviso de pedido novo na tela da produção (mensagem + som).
- Grupos por data (Atrasados, Hoje, Amanhã, Próximos dias) na fila de produção e na TV.
- TV: pedidos com foto aparecem em card maior (até 2 por coluna), com a data quando não é hoje. Função tv_feed atualizada no Supabase.
- Recebimento enxuto: produção não inicia transporte; o atendimento recebe direto; uma única caixa de conferência.

## v1.4 (commit 7f895e1)
- Produção com 2 cliques: Iniciar produção e Pronto para subir.
- Sem conferência de montagem na produção (a conferência é feita no atendimento, no recebimento).
- A ficha não abre mais em pop-up ao iniciar a produção.

## v1.3 (commit f68238b)
- Número da versão visível no login e no menu do usuário.

## v1.2 (commit 30207cb)
- Ficha vira pop-up obrigatório (não some sozinha, Esc não fecha, Enter imprime).
- Produção também abre a ficha ao iniciar.

## v1.1 (commit 755c93a)
- Botão "Imprimir agora" na ficha.

## v1.0 (commit 5e68fbb)
- Primeira versão online definitiva (Supabase + Cloudflare, login simples, TV por link, estações de impressão, túnel /sb).
