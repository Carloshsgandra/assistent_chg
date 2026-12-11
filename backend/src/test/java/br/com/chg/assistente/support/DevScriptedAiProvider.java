package br.com.chg.assistente.support;

import java.util.List;
import java.util.Map;

import br.com.chg.assistente.assistant.AiProvider;

/**
 * Somente para desenvolvimento local da interface (DEV_SCRIPTED_AI=true no LocalDevApplication): segue um
 * roteiro fixo — consulta get_today, propõe uma tarefa quando a mensagem pede e responde com um texto marcado
 * como simulação. Não é IA e não existe no código de produção.
 */
final class DevScriptedAiProvider implements AiProvider {

	@Override
	public boolean configured() {
		return true;
	}

	@Override
	public String model() {
		return "roteiro-local (simulação, sem IA)";
	}

	@Override
	public Session open(String system, List<ToolSpec> tools, List<Turn> history, String userMessage) {
		return new Session() {
			private int step;
			private String lastResult = "";

			@Override
			public Reply next() {
				if (step++ == 0) {
					var calls = new java.util.ArrayList<ToolCall>();
					calls.add(new ToolCall("dev-1", "get_today", Map.of()));
					if (userMessage.toLowerCase().contains("tarefa")) {
						calls.add(new ToolCall("dev-2", "propose_task", Map.of("title", "Tarefa proposta na simulação")));
					}
					return new Reply("", calls, Stop.TOOL_USE);
				}
				return new Reply("[Simulação local, sem IA] Consultei o painel de hoje (" + lastResult.length()
						+ " caracteres de dados). Histórico desta conversa: " + history.size() + " mensagens.", List.of(),
						Stop.END);
			}

			@Override
			public void addToolResults(List<ToolResult> results) {
				lastResult = results.get(0).content();
			}
		};
	}
}
