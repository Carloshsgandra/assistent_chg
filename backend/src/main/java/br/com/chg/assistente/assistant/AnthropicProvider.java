package br.com.chg.assistente.assistant;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.AnthropicException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.models.beta.AnthropicBeta;
import com.anthropic.models.beta.messages.BetaContentBlock;
import com.anthropic.models.beta.messages.BetaContentBlockParam;
import com.anthropic.models.beta.messages.BetaMessage;
import com.anthropic.models.beta.messages.BetaOutputConfig;
import com.anthropic.models.beta.messages.BetaStopReason;
import com.anthropic.models.beta.messages.BetaTool;
import com.anthropic.models.beta.messages.BetaToolResultBlockParam;
import com.anthropic.models.beta.messages.BetaToolUseBlock;
import com.anthropic.models.beta.messages.MessageCreateParams;

/**
 * Adaptador para a API da Anthropic (SDK oficial). Laço de ferramentas manual: cada pedido de ferramenta
 * volta para a aplicação, que decide executar (leitura) ou apenas registrar uma proposta (escrita).
 *
 * Dentro de uma sessão o histórico é só acrescentado (a resposta completa, incluindo blocos de raciocínio,
 * é reenviada sem alteração). Entre sessões apenas o texto visível é reenviado, sem blocos de raciocínio.
 */
@Component
class AnthropicProvider implements AiProvider {

	private static final Logger log = LoggerFactory.getLogger(AnthropicProvider.class);

	private final AssistantProperties props;
	private volatile AnthropicClient client;

	AnthropicProvider(AssistantProperties props) {
		this.props = props;
	}

	@Override
	public boolean configured() {
		return props.configured();
	}

	@Override
	public String model() {
		return props.model();
	}

	private AnthropicClient client() {
		AnthropicClient c = client;
		if (c == null) {
			synchronized (this) {
				if (client == null) {
					client = AnthropicOkHttpClient.builder()
						.apiKey(props.apiKey())
						.timeout(props.timeout())
						.maxRetries(2)
						.build();
				}
				c = client;
			}
		}
		return c;
	}

	@Override
	public Session open(String system, List<ToolSpec> tools, List<Turn> history, String userMessage) {
		return new AnthropicSession(request(system, tools, history, userMessage));
	}

	/** Corpo inicial da requisição (separado para teste do formato enviado). */
	MessageCreateParams.Builder request(String system, List<ToolSpec> tools, List<Turn> history, String userMessage) {
		MessageCreateParams.Builder params = MessageCreateParams.builder()
			.model(props.model())
			.maxTokens(props.maxTokens())
			.system(system)
			.outputConfig(BetaOutputConfig.builder().effort(BetaOutputConfig.Effort.of(props.effort())).build())
			// Se o modelo recusar por classificador de segurança, a API tenta um modelo alternativo.
			.addBeta(AnthropicBeta.SERVER_SIDE_FALLBACK_2026_07_01)
			.fallbacksDefault();
		for (ToolSpec t : tools) {
			params.addTool(toTool(t));
		}
		for (Turn turn : history) {
			if (turn.role() == Role.USER) {
				params.addUserMessage(turn.text());
			}
			else {
				params.addAssistantMessage(turn.text());
			}
		}
		params.addUserMessage(userMessage);
		return params;
	}

	private static BetaTool toTool(ToolSpec spec) {
		Map<String, Object> schema = spec.inputSchema();
		BetaTool.InputSchema.Properties.Builder props = BetaTool.InputSchema.Properties.builder();
		@SuppressWarnings("unchecked")
		Map<String, Object> properties = (Map<String, Object>) schema.getOrDefault("properties", Map.of());
		properties.forEach((name, def) -> props.putAdditionalProperty(name, JsonValue.from(def)));
		BetaTool.InputSchema.Builder input = BetaTool.InputSchema.builder().properties(props.build());
		@SuppressWarnings("unchecked")
		List<String> required = (List<String>) schema.get("required");
		if (required != null && !required.isEmpty()) {
			input.required(required);
		}
		return BetaTool.builder().name(spec.name()).description(spec.description()).inputSchema(input.build()).build();
	}

	private final class AnthropicSession implements Session {

		private final MessageCreateParams.Builder params;
		private BetaMessage last;

		AnthropicSession(MessageCreateParams.Builder params) {
			this.params = params;
		}

		@Override
		public Reply next() {
			try {
				last = client().beta().messages().create(params.build());
			}
			catch (RateLimitException ex) {
				throw new ProviderException("O provedor de IA está limitando as requisições. Tente em instantes.", true,
						ex);
			}
			catch (AnthropicServiceException ex) {
				// Sem corpo da resposta no log: pode conter trechos dos dados enviados.
				log.warn("Falha na API da Anthropic: status {}", ex.statusCode());
				String msg = ex.statusCode() == 401 || ex.statusCode() == 403
						? "A chave do provedor de IA foi recusada. Verifique ANTHROPIC_API_KEY."
						: "O provedor de IA retornou um erro (" + ex.statusCode() + "). Tente novamente.";
				throw new ProviderException(msg, false, ex);
			}
			catch (AnthropicException ex) {
				log.warn("Falha de comunicação com a Anthropic: {}", ex.getClass().getSimpleName());
				throw new ProviderException("Não foi possível falar com o provedor de IA. Tente novamente.", false, ex);
			}
			return toReply(last);
		}

		@Override
		public void addToolResults(List<ToolResult> results) {
			if (last == null) {
				throw new IllegalStateException("Nenhuma resposta para continuar");
			}
			params.addMessage(last);
			List<BetaContentBlockParam> blocks = new ArrayList<>();
			for (ToolResult r : results) {
				blocks.add(BetaContentBlockParam.ofToolResult(BetaToolResultBlockParam.builder()
					.toolUseId(r.callId())
					.content(r.content())
					.isError(r.error())
					.build()));
			}
			params.addUserMessageOfContentBlockParams(blocks);
		}
	}

	static Reply toReply(BetaMessage message) {
		StringBuilder text = new StringBuilder();
		List<ToolCall> calls = new ArrayList<>();
		for (BetaContentBlock block : message.content()) {
			block.text().ifPresent(t -> {
				if (!text.isEmpty()) {
					text.append("\n\n");
				}
				text.append(t.text());
			});
			block.toolUse().ifPresent(u -> calls.add(toCall(u)));
		}
		BetaStopReason reason = message.stopReason().orElse(null);
		Stop stop;
		if (BetaStopReason.TOOL_USE.equals(reason)) {
			stop = Stop.TOOL_USE;
		}
		else if (BetaStopReason.END_TURN.equals(reason) || BetaStopReason.STOP_SEQUENCE.equals(reason)) {
			stop = Stop.END;
		}
		else if (BetaStopReason.MAX_TOKENS.equals(reason)) {
			stop = Stop.MAX_TOKENS;
		}
		else if (BetaStopReason.REFUSAL.equals(reason)) {
			stop = Stop.REFUSAL;
		}
		else {
			stop = Stop.OTHER;
		}
		return new Reply(text.toString(), calls, stop);
	}

	@SuppressWarnings("unchecked")
	private static ToolCall toCall(BetaToolUseBlock u) {
		Map<String, Object> input;
		try {
			Map<String, Object> parsed = u.input(Map.class);
			input = parsed == null ? Map.of() : new LinkedHashMap<>(parsed);
		}
		catch (RuntimeException ex) {
			input = null; // entrada inválida: tratada como erro de ferramenta
		}
		return new ToolCall(u.id(), u.name(), input);
	}
}
