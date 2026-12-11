package br.com.chg.assistente.shared.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.forwardedUrl;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

import br.com.chg.assistente.support.ApiTest;

/** O frontend empacotado (aqui, um index.html de teste em src/test/resources/spa-fixture) e a API convivem. */
@TestPropertySource(properties = "app.frontend.location=classpath:/spa-fixture/")
class SpaIntegrationTest extends ApiTest {

	@Test
	void servesIndexForClientRoutesWithFrontendPolicy() throws Exception {
		for (String path : new String[] { "/index.html", "/financas", "/financas/importar" }) {
			mvc.perform(get(path))
				.andExpect(status().isOk())
				.andExpect(content().string(org.hamcrest.Matchers.containsString("teste-spa")))
				.andExpect(header().string("Content-Security-Policy", SecurityConfig.FRONTEND_CSP));
		}
		// A raiz passa pela "welcome page" do Spring, que encaminha (forward) para o index.html acima.
		mvc.perform(get("/")).andExpect(status().isOk()).andExpect(forwardedUrl("index.html"));
	}

	@Test
	void apiKeepsStrictPolicyAndIsNeverReplacedByIndex() throws Exception {
		mvc.perform(get("/api/tasks")).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/nao-existe")).andExpect(status().isUnauthorized());
		String token = register();
		var missing = call(token, get("/api/nao-existe")).andExpect(status().isNotFound()).andReturn().getResponse();
		assertThat(missing.getContentAsString()).doesNotContain("teste-spa");
		assertThat(missing.getHeader("Content-Security-Policy")).isEqualTo(SecurityConfig.API_CSP);
	}

	@Test
	void missingAssetsAre404AndWritesStayProtected() throws Exception {
		mvc.perform(get("/chunk-inexistente.js")).andExpect(status().isNotFound());
		mvc.perform(post("/financas")).andExpect(status().isUnauthorized());
	}

	@Test
	void clientRouteDetection() {
		assertThat(SpaWebConfig.SpaFallbackResolver.isClientRoute("financas/importar")).isTrue();
		assertThat(SpaWebConfig.SpaFallbackResolver.isClientRoute("api/tasks")).isFalse();
		assertThat(SpaWebConfig.SpaFallbackResolver.isClientRoute("actuator/health")).isFalse();
		assertThat(SpaWebConfig.SpaFallbackResolver.isClientRoute("main-ABC.js")).isFalse();
	}
}
