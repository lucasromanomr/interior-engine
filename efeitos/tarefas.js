// As contas que podem ir para o Worker: conta(T, dados) é um gerador que devolve só números e arrays tipados. `fontes` é o código que entra na
// chave do cache (veja cache.js). Para acrescentar uma, basta pôr aqui; quem usa chama trabalha('nome', dados), de trabalho.js.
import * as vegetacao from './vegetacao-calculo.js';

export const TAREFAS = { vegetacao: { conta: vegetacao.calcula, fontes: vegetacao.FONTES } };
