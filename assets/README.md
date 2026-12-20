# assets

Material **fixo** dos roteiros: o mesmo para todos os pedidos (ver `docs/ENTENDIMENTO.md`, §3–4).

- No git ficam só **texto e metadados**: manifesto (`roteiro.json`), mapa de slots, texto da narração, registro de licenças.
- **Binários** (clipes Seedance, Veo/Flow, stock, trilha, narração mestre, master) ficam no storage, em `roteiros/vN/…`. O `.gitignore` bloqueia vídeo e áudio de propósito.
- Um roteiro publicado é **imutável**: qualquer mudança de cena, narração ou voz vira uma versão nova (`roteiro-v2`), e o cache de TTS da versão antiga não é reaproveitado.

| Pasta | Conteúdo |
|---|---|
| `roteiro-v1/` | Roteiro único da v1: caça aos presentes, abertura e fechamento Seedance, 5–7 cenas |

Antes de vender, registrar em `LICENCAS.md` a origem e a licença comercial de cada stock, trilha e efeito, e os termos de uso comercial de Seedance, Veo/Flow e do provedor de TTS.
