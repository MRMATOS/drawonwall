# Draw On Wall

Projetor virtual no navegador usando **dois celulares** na mesma rede Wi-Fi:
- **Celular no tripé (`camera.html`)**: ideal para o **iPhone 16 Pro** — transmite a câmera traseira (lente 1×) em tempo real via WebRTC e exibe um QR Code.
- **Celular na mão (`viewer.html`)**: ideal para o **Galaxy Note 9** (a S Pen funciona ótimo!) — recebe o vídeo com baixa latência e aplica sua imagem com remoção de fundo, troca de cor do traço, modo contorno, grade com coordenadas, calibração dos 4 cantos (perspectiva), pontos de referência e zoom local.

## Como usar

1. Cole **4 pedacinhos de fita crepe** na parede formando um retângulo (sua área de pintura).
2. Abra o site publicado no GitHub Pages: `https://mrmatos.github.io/drawonwall/`
3. No **iPhone 16 Pro**, toque em **Usar como Câmera**, posicione no tripé (de preferência na lente `1×` e no carregador) e se quiser toque em **Escurecer** para economizar bateria/evitar calor.
4. No **Galaxy Note 9**, escaneie o QR Code exibido no iPhone (ou toque em **Usar como Visor** e digite o código de 4 caracteres).
5. Na aba **Imagem**, envie seu desenho (PNG/JPG/WebP/SVG), ajuste a opacidade e use:
   - **Tirar branco** / **Tirar preto** para apagar o fundo automaticamente (com slider de sensibilidade).
   - **Contorno** para transformar formas preenchidas em linhas transparentes.
   - **Cor do traço** para deixar as linhas em alto contraste sobre parede clara ou escura.
6. Toque em **Cantos** e arraste os marcadores `1`–`4` até as 4 fitas na parede.
7. Opcional: toque em **Pontos** para fixar bolinhas numeradas nos vértices que você quer riscar, ou em **Alinhar → Salvar referência do tripé** para detectar se alguém esbarrou no tripé.
8. Toque em **Travar** para não mexer sem querer enquanto desenha e use **pinça/zoom** para enxergar o lápis de perto.

## Privacidade & Latência

- **Zero backend:** o GitHub Pages apenas carrega os arquivos estáticos com `https://`.
- **Vídeo direto (P2P):** o stream de vídeo vai direto do iPhone para o Galaxy pela sua rede Wi-Fi via WebRTC (apenas o pareamento inicial usa sinalização PeerJS).
- **Imagens 100% locais:** a imagem que você envia para pintar nunca sai do seu celular.
