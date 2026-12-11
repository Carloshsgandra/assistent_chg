package br.com.chg.assistente.auth;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import br.com.chg.assistente.support.IntegrationTest;

@TestPropertySource(properties = "app.security.registration-enabled=false")
class RegistrationDisabledIntegrationTest extends IntegrationTest {

	@Autowired
	MockMvc mvc;

	@Test
	void registrationIsBlockedWhenDisabled() throws Exception {
		mvc.perform(get("/api/auth/config")).andExpect(jsonPath("$.registrationEnabled").value(false));
		mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
				{"name":"X","email":"x@exemplo.com","password":"senha-forte-123"}
				"""))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("REGISTRATION_DISABLED"));
	}
}
