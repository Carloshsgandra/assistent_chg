package br.com.chg.assistente.assistant;

import java.util.List;
import java.util.Map;

/**
 * Porta para o modelo de linguagem. O domínio do assistente conhece só estes tipos; trocar de provedor
 * significa escrever outro adaptador. O provedor nunca acessa o banco: ele só pede ferramentas, que a
 * aplicação executa com as regras e o dono dos dados de cada módulo.
 */
public interface AiProvider {

	boolean configured();

	/** Nome do modelo efetivamente usado (exibido ao usuário). */
	String model();

	/**
	 * Abre uma rodada de conversa. history traz apenas os textos visíveis dos turnos anteriores, em ordem.
	 * O system e as tools ficam fixos durante toda a sessão.
	 */
	Session open(String system, List<ToolSpec> tools, List<Turn> history, String userMessage);

	interface Session {

		/** Chama o modelo com o estado atual. */
		Reply next();

		/** Anexa a última resposta e os resultados das ferramentas pedidas nela, na mesma ordem. */
		void addToolResults(List<ToolResult> results);
	}

	enum Role {
		USER, ASSISTANT
	}

	record Turn(Role role, String text) {
	}

	/** inputSchema: JSON Schema (objeto) das entradas. */
	record ToolSpec(String name, String description, Map<String, Object> inputSchema) {
	}

	record ToolCall(String id, String name, Map<String, Object> input) {
	}

	record ToolResult(String callId, String content, boolean error) {
	}

	enum Stop {
		END, TOOL_USE, MAX_TOKENS, REFUSAL, OTHER
	}

	record Reply(String text, List<ToolCall> toolCalls, Stop stop) {
	}

	/** Falha ao falar com o provedor (rede, limite, chave inválida). A mensagem é segura para o usuário. */
	class ProviderException extends RuntimeException {

		private final boolean rateLimited;

		public ProviderException(String message, boolean rateLimited, Throwable cause) {
			super(message, cause);
			this.rateLimited = rateLimited;
		}

		public boolean rateLimited() {
			return rateLimited;
		}
	}
}
