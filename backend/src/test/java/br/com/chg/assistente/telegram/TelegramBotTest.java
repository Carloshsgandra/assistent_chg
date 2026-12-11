package br.com.chg.assistente.telegram;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class TelegramBotTest {

	@Test
	void parsesCommandsIncludingBotSuffix() {
		assertThat(TelegramBot.commandOf("/Hoje@AssistenteBot")).isEqualTo("/hoje");
		assertThat(TelegramBot.commandOf("/nova  pagar conta")).isEqualTo("/nova");
		assertThat(TelegramBot.argOf("/nova  pagar conta")).isEqualTo("pagar conta");
		assertThat(TelegramBot.commandOf("texto livre")).isEmpty();
		assertThat(TelegramBot.argOf("texto livre")).isEmpty();
	}

	@Test
	void pairingCodesAvoidAmbiguousCharacters() {
		for (int i = 0; i < 200; i++) {
			assertThat(TelegramService.randomCode()).hasSize(10).doesNotContainPattern("[01OIL]");
		}
	}
}
