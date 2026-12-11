package br.com.chg.assistente.telegram;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.sun.net.httpserver.HttpServer;

import tools.jackson.databind.json.JsonMapper;

/** Exercita o cliente HTTP contra um servidor local que imita a Bot API (sem rede externa). */
class TelegramHttpClientTest {

	private static final String TOKEN = "123456:SEGREDO-NAO-PODE-VAZAR";

	private HttpServer server;
	private final Map<String, String> bodies = new ConcurrentHashMap<>();
	private final Map<String, String> responses = new ConcurrentHashMap<>();
	private TelegramHttpClient client;

	@BeforeEach
	void start() throws IOException {
		server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		server.createContext("/", exchange -> {
			String path = exchange.getRequestURI().getPath();
			String method = path.substring(path.lastIndexOf('/') + 1);
			bodies.put(method + "@" + path.substring(0, path.lastIndexOf('/')),
					new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
			byte[] out = responses.getOrDefault(method, "{\"ok\":true,\"result\":true}").getBytes(StandardCharsets.UTF_8);
			int code = method.equals("broken") ? 500 : 200;
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(code, out.length);
			exchange.getResponseBody().write(out);
			exchange.close();
		});
		server.start();
		String base = "http://127.0.0.1:" + server.getAddress().getPort();
		client = new TelegramHttpClient(new TelegramProperties(TOKEN, base, Duration.ofSeconds(1), null),
				JsonMapper.builder().build());
	}

	@AfterEach
	void stop() {
		server.stop(0);
	}

	@Test
	void parsesUpdatesAndSendsKeyboard() {
		responses.put("getUpdates", """
				{"ok":true,"result":[
				 {"update_id":10,"message":{"chat":{"id":42,"type":"private"},"from":{"username":"carlos"},"text":"/hoje"}},
				 {"update_id":11,"callback_query":{"id":"cb1","data":"done:x","message":{"chat":{"id":42}}}},
				 {"update_id":12,"edited_message":{}}]}""");
		List<TelegramClient.Update> updates = client.getUpdates(5, 1);
		assertThat(updates).hasSize(3);
		assertThat(updates.get(0).message()).isEqualTo(new TelegramClient.Message(42, "private", "carlos", "/hoje"));
		assertThat(updates.get(1).callback()).isEqualTo(new TelegramClient.Callback("cb1", 42, "done:x"));
		assertThat(updates.get(2).message()).isNull();
		assertThat(bodies.get("getUpdates@/bot" + TOKEN)).contains("\"offset\":5");

		client.sendMessage(42, "Oi", List.of(List.of(new TelegramClient.Button("Sim", "a:1"))));
		assertThat(bodies.get("sendMessage@/bot" + TOKEN))
			.contains("\"chat_id\":42")
			.contains("\"inline_keyboard\":[[{")
			.contains("\"callback_data\":\"a:1\"");

		responses.put("getMe", "{\"ok\":true,\"result\":{\"username\":\"MeuBot\"}}");
		assertThat(client.botUsername()).contains("MeuBot");
	}

	@Test
	void errorsNeverContainTheToken() {
		responses.put("sendMessage", "{\"ok\":false,\"description\":\"Bad Request: chat not found\"}");
		assertThatThrownBy(() -> client.sendMessage(1, "x", null))
			.isInstanceOf(TelegramClient.TelegramException.class)
			.hasMessageContaining("chat not found")
			.hasMessageNotContaining("SEGREDO");

		TelegramHttpClient offline = new TelegramHttpClient(
				new TelegramProperties(TOKEN, "http://127.0.0.1:1", Duration.ofSeconds(1), null), JsonMapper.builder().build());
		assertThatThrownBy(() -> offline.getUpdates(0, 1))
			.isInstanceOf(TelegramClient.TelegramException.class)
			.hasMessageNotContaining("SEGREDO")
			.hasNoCause();
		assertThat(new TelegramProperties(TOKEN, null, null, null).toString()).doesNotContain("SEGREDO");
	}
}
