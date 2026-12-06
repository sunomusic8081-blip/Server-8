# Estado de verificação — MiraFriends SERVER

## Correções e recursos implementados

- Rotas de lives montadas no Express e migration 005 aditiva para lives e banner de perfil.
- Compatibilidade de colunas de referência para bancos Neon antigos: migrações adaptam tipos das colunas que referenciam `mf_users.id` ao tipo real existente (por exemplo, UUID), preservando as demais colunas.
- Corrigida gravação de interações do Reino dos Kwamis para usar `mf_kwami_interactions`, que é a tabela criada pela migration 003.
- Banner: campo `banner_media_id`, validação de propriedade da imagem e retorno de `banner_url` para perfil próprio e público.
- Upload: validação de tamanho, MIME e assinatura do arquivo; suporte multipart no campo `file`; armazenamento persistente de bytes no PostgreSQL, sem depender do disco efêmero do Render.
- IA: aliases compartilhados MF_AI_*, KWAMI_AI_* e OPENAI_* sem expor tokens; mensagens 502/503 saneadas para identificar endpoint/modelo/provedor sem revelar chaves; corpo compatível com Chat Completions.
- Lives: controle transacional de entrada, limite de participantes, comentários, reações, coanfitriões e validação de participantes na sinalização WebRTC; limpeza das salas ao sair/desconectar.
- Documentação de endpoints e variáveis ambientais atualizada.

## Verificações executadas

- `npm run check`: aprovado (sintaxe de todos os módulos JavaScript).
- `npm test`: 24 testes aprovados, 0 falhas, 0 ignorados quando o projeto MiraFriends está ao lado do MiraServer.
- Os testes incluem compatibilidade UUID/TEXT, ausência de operações destrutivas nas migrations verificadas, rota de lives montada, nome de tabela das interações, campo/rotas de banner, contratos de autenticação e verificações estáticas do frontend.

## Ainda não verificado em ambiente real

- Não foi executado `npm install` nem a inicialização real do servidor neste ambiente.
- Migrações e consultas não foram executadas no Neon real: não foi fornecida a `DATABASE_URL`.
- Login, upload, publicação de fotos e IA não puderam ser exercitados contra Render/Neon.
- A conexão WebRTC não foi testada entre aparelhos reais; redes restritivas podem exigir TURN.
- O provedor/modelo externo de IA não foi chamado; a configuração local só pode ser verificada no serviço Render com as variáveis reais.
