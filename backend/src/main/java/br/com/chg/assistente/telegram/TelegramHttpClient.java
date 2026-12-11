package br.com.chg.assistente.telegram;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Cliente HTTP da Bot API. O token faz parte da URL, então nenhuma exceção original é propagada nem logada:
 * todas viram {@link TelegramException} com mensagem sem URL.
 */
@Component
class TelegramHttpClient implements TelegramClient {

	private final TelegramProperties props;
	private final JsonMapper json;
	private final RestClient rest;
	private volatile Optional<String> username;

	TelegramHttpClient(TelegramProperties props, JsonMapper json) {
		this.props = props;
		this.json = json;
		JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
				HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
		factory.setReadTimeout(props.pollTimeout().plusSeconds(15));
		this.rest = RestClient.builder().requestFactory(factory).build();
	}

	@Override
	public boolean configured() {
		return props.configured();
	}

	@Override
	public Optional<String> botUsername() {
		Optional<String> u = username;
		if (u == null) {
			try {
				JsonNode me = call("getMe", Map.of());
				u = Optional.ofNullable(me.path("username").asString(null));
			}
			catch (TelegramException ex) {
				return Optional.empty(); // tenta de novo na próxima vez
			}
			username = u;
		}
		return u;
	}

	@Override
	public List<Update> getUpdates(long offset, int timeoutSeconds) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("offset", offset);
		body.put("timeout", timeoutSeconds);
		body.put("allowed_updates", List.of("message", "callback_query"));
		JsonNode result = call("getUpdates", body);
		List<Update> updates = new ArrayList<>();
		for (JsonNode u : result) {
			long id = u.path("update_id").asLong();
			JsonNode m = u.path("message");
			JsonNode c = u.path("callback_query");
			if (!m.isMissingNode()) {
				updates.add(new Update(id, new Message(m.path("chat").path("id").asLong(),
						m.path("chat").path("type").asString(""), m.path("from").path("username").asString(null),
						m.path("text").asString(null)), null));
			}
			else if (!c.isMissingNode()) {
				updates.add(new Update(id, null, new Callback(c.path("id").asString(),
						c.path("message").path("chat").path("id").asLong(), c.path("data").asString(""))));
			}
			else {
				updates.add(new Update(id, null, null));
			}
		}
		return updates;
	}

	@Override
	public void sendMessage(long chatId, String text, List<List<Button>> buttons) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("chat_id", chatId);
		body.put("text", text);
		body.put("link_preview_options", Map.of("is_disabled", true));
		if (buttons != null && !buttons.isEmpty()) {
			body.put("reply_markup", Map.of("inline_keyboard", buttons.stream()
				.map(row -> row.stream().map(b -> Map.of("text", b.text(), "callback_data", b.callbackData())).toList())
				.toList()));
		}
		call("sendMessage", body);
	}

	@Override
	public void answerCallback(String callbackId, String text) {
		call("answerCallbackQuery", Map.of("callback_query_id", callbackId, "text", text));
	}

	@Override
	public void typing(long chatId) {
		try {
			call("sendChatAction", Map.of("chat_id", chatId, "action", "typing"));
		}
		catch (TelegramException ignored) {
			// apenas cosmético
		}
	}

	private JsonNode call(String method, Map<String, Object> body) {
		if (!props.configured()) {
			throw new TelegramException("Telegram não configurado");
		}
		String raw;
		try {
			raw = rest.post()
				.uri(props.apiBase() + "/bot" + props.botToken() + "/" + method)
				.contentType(MediaType.APPLICATION_JSON)
				.body(json.writeValueAsString(body))
				.retrieve()
				.body(String.class);
		}
		catch (RestClientResponseException ex) {
			throw new TelegramException("Bot API respondeu " + ex.getStatusCode().value() + " em " + method);
		}
		catch (RuntimeException ex) {
			throw new TelegramException("Falha de comunicação com a Bot API em " + method + " ("
					+ ex.getClass().getSimpleName() + ")");
		}
		JsonNode node = json.readTree(raw);
		if (!node.path("ok").asBoolean(false)) {
			throw new TelegramException("Bot API recusou " + method + ": " + node.path("description").asString(""));
		}
		return node.path("result");
	}
}
