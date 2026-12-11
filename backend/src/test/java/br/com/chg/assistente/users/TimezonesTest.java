package br.com.chg.assistente.users;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

import br.com.chg.assistente.shared.web.ApiException;

class TimezonesTest {

	@Test
	void acceptsIanaIds() {
		assertThat(Timezones.requireValid(" America/Sao_Paulo ")).isEqualTo("America/Sao_Paulo");
	}

	@Test
	void rejectsUnknownIds() {
		assertThatThrownBy(() -> Timezones.requireValid("Marte/Olympus")).isInstanceOf(ApiException.class);
	}
}
