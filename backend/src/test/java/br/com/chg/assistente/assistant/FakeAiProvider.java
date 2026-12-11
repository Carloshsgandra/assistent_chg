package br.com.chg.assistente.assistant;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;

/**
 * Provedor roteirizado para testes: cada next() devolve a próxima resposta da fila e registra o que a
 * aplicação enviou (system, histórico, resultados de ferramentas). Não acessa rede.
 */
public class FakeAiProvider implements AiProvider {

	final Deque<Reply> script = new ArrayDeque<>();
	final List<String> systems = new ArrayList<>();
	public final List<List<Turn>> histories = new ArrayList<>();
	final List<List<ToolSpec>> toolSets = new ArrayList<>();
	final List<List<ToolResult>> toolResults = new ArrayList<>();
	RuntimeException failure;

	public void reset() {
		script.clear();
		systems.clear();
		histories.clear();
		toolSets.clear();
		toolResults.clear();
		failure = null;
	}

	public FakeAiProvider then(Reply reply) {
		script.add(reply);
		return this;
	}

	public static Reply text(String text) {
		return new Reply(text, List.of(), Stop.END);
	}

	public static Reply tools(ToolCall... calls) {
		return new Reply("", List.of(calls), Stop.TOOL_USE);
	}

	public static ToolCall toolCall(String id, String name, Map<String, Object> input) {
		return new ToolCall(id, name, input);
	}

	@Override
	public boolean configured() {
		return true;
	}

	@Override
	public String model() {
		return "fake-model";
	}

	@Override
	public Session open(String system, List<ToolSpec> tools, List<Turn> history, String userMessage) {
		systems.add(system);
		List<Turn> h = new ArrayList<>(history);
		h.add(new Turn(Role.USER, userMessage));
		histories.add(h);
		toolSets.add(tools);
		return new Session() {
			@Override
			public Reply next() {
				if (failure != null) {
					throw failure;
				}
				if (script.isEmpty()) {
					throw new IllegalStateException("Roteiro do FakeAiProvider vazio");
				}
				return script.poll();
			}

			@Override
			public void addToolResults(List<ToolResult> results) {
				toolResults.add(results);
			}
		};
	}
}
