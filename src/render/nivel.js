// Níveis de gráficos do mundo, dos carros e do pódio: 'alta', 'media', 'baixa' e 'movel' (telemóveis e tablets; abaixo de 'baixa').
// Quem pergunta "é fraco?" usa fraco(); quem tem uma tabela por nível usa por(). Um nível desconhecido nunca pode cair nos valores altos num telemóvel.
import { APARELHO } from '../core/aparelho.js';

export const eMovel = (q) => q === 'movel', fraco = (q) => q === 'baixa' || q === 'movel';
/** Linha da tabela para o nível q; 'movel' sem linha própria usa a de 'baixa'. */
export const por = (T, q, omissao = 'alta') => T[q] ?? (eMovel(q) ? T.baixa : undefined) ?? T[omissao];
/** Cascatas de sombra do sol: três no computador, uma em telemóveis (decide-se no arranque, porque entra no código dos shaders). */
export const SOL_N = APARELHO.movel ? 1 : 3;
