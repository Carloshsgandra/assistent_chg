package br.com.chg.assistente.telegram;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.support.ApiTest;

/** Sem TELEGRAM_BOT_TOKEN: nada de pareamento, status informa a desativação. */
class TelegramDisabledIntegrationTest extends ApiTest {

	@Test
	void pairingIsUnavailableWithoutToken() throws Exception {
		String token = register();
		call(token, get("/api/telegram/status"))
			.andExpect(jsonPath("$.configured").value(false))
			.andExpect(jsonPath("$.linked").value(false));
		call(token, post("/api/telegram/pairing-code"))
			.andExpect(status().isServiceUnavailable())
			.andExpect(jsonPath("$.code").value("TELEGRAM_NOT_CONFIGURED"));
	}
}
