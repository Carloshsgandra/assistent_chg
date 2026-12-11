package br.com.chg.assistente.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import com.anthropic.core.ObjectMappers;
import com.fasterxml.jackson.databind.JsonNode;

import br.com.chg.assistente.assistant.AiProvider.Role;
import br.com.chg.assistente.assistant.AiProvider.ToolSpec;
import br.com.chg.assistente.assistant.AiProvider.Turn;

/** Verifica o corpo enviado à API sem chamar a rede. */
class AnthropicProviderTest {

	private final AssistantProperties props = new AssistantProperties("sk-test", "claude-opus-5-5", "medium", 16000,
			8, 20, Duration.ofMinutes(1), 30);

	@Test
	void buildsRequestWithModelEffortFallbacksToolsAndHistory() throws Exception {
		var provider = new AnthropicProvider(props);
		var params = provider.request("SYS",
				List.of(new ToolSpec("list_tasks", "Lista", Map.of("type", "object", "properties",
						Map.of("view", Map.of("type", "string", "enum", List.of("OPEN"))), "required", List.of("view")))),
				List.of(new Turn(Role.USER, "oi"), new Turn(Role.ASSISTANT, "olá")), "e agora?")
			.build();

		JsonNode body = ObjectMappers.jsonMapper().valueToTree(params._body());
		assertThat(body.get("model").asText()).isEqualTo("claude-opus-5-5");
		assertThat(body.get("max_tokens").asInt()).isEqualTo(16000);
		assertThat(body.get("system").asText()).isEqualTo("SYS");
		assertThat(body.at("/output_config/effort").asText()).isEqualTo("medium");
		assertThat(body.get("fallbacks").asText()).isEqualTo("default");
		assertThat(body.has("thinking")).isFalse();
		assertThat(body.at("/tools/0/name").asText()).isEqualTo("list_tasks");
		assertThat(body.at("/tools/0/input_schema/type").asText()).isEqualTo("object");
		assertThat(body.at("/tools/0/input_schema/properties/view/enum/0").asText()).isEqualTo("OPEN");
		assertThat(body.at("/tools/0/input_schema/required/0").asText()).isEqualTo("view");
		assertThat(body.at("/messages/0/role").asText()).isEqualTo("user");
		assertThat(body.at("/messages/1/role").asText()).isEqualTo("assistant");
		assertThat(body.at("/messages/2/content").asText()).isEqualTo("e agora?");
		assertThat(params._headers().values("anthropic-beta")).anyMatch(v -> v.contains("server-side-fallback-2026-07-01"));
	}

	@Test
	void neverPrintsTheKey() {
		assertThat(props.toString()).doesNotContain("sk-test");
		assertThat(new AnthropicProvider(new AssistantProperties(" ", null, null, 0, 0, 0, null, 0)).configured()).isFalse();
	}
}
