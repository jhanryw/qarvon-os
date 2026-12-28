# Três ativos de vidro necessários

Não consigo gerar vidro óptico com a qualidade da referência; vidro feito por código foi justamente o reprovado. Gere externamente (o mesmo gerador da referência serve) e salve em `ativos/` com estes nomes. Depois: `python3 src/build.py`.

**Ideia comum:** blocos de cristal cortados no ângulo do Q e do V (cerca de 72° em relação à base). É o que os torna da Qarvon, e não uma cópia da referência.

**Regras para os três:** fundo liso quase preto (#0A1220 ou mais escuro), sem texto, sem logo, sem objetos extras, PNG, no mínimo o tamanho indicado. A composição aplica o modo "clarear", então o fundo precisa ser escuro e uniforme.

| Arquivo | Tamanho | Onde o objeto fica |
|---|---|---|
| `A1.png` | 2400 × 1568 (3:2) | metade superior direita; esquerda e base livres |
| `A2.png` | 2160 × 1700 (5:4) | centro-inferior; topo livre; base do objeto refletida |
| `A3.png` | 1960 × 2160 (9:10) | vertical, à direita, pode sangrar no topo e na base; esquerda livre |

**A1**
> Studio photograph of a single long optical crystal prism with both ends cut at a sharp 72 degree angle, lying diagonally on a dark matte surface, real glass with internal refraction, crisp polished edges, subtle blue spectral dispersion with a faint violet and amber fringe, one hard key light from the upper right, soft caustics on the floor, deep near-black navy background (#0A1220), generous empty space on the left and bottom, 100mm lens, photorealistic, no text

**A2**
> Studio photograph of two thick parallel crystal slabs standing upright, each cut as a parallelogram leaning 72 degrees, one wider and one thin, a single blue light beam passing through and splitting into restrained spectral color, mirror-dark floor with soft reflection, near-black navy background (#0A1220), top third completely empty, photorealistic optical glass, no text

**A3**
> Extreme close-up of the slanted 72 degree polished edge of a thick optical crystal slab, running from top to bottom on the right side of the frame, layered internal reflections, fine chromatic dispersion in cool blue, near-black navy background (#0A1220), left half empty, macro photography, photorealistic, no text
