package br.com.chg.assistente.support;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * Base dos testes de integração: aplicação completa + Flyway + PostgreSQL embarcado.
 */
@SpringBootTest(properties = {
		"app.security.jwt.secret=test-secret-0123456789-0123456789-0123456789",
		"app.security.registration-enabled=true",
		"app.security.refresh-token.cookie-secure=true" })
@AutoConfigureMockMvc
public abstract class IntegrationTest {

	@DynamicPropertySource
	static void datasource(DynamicPropertyRegistry registry) {
		var pg = EmbeddedPostgresSupport.get();
		registry.add("spring.datasource.url", () -> pg.getJdbcUrl("postgres", "postgres"));
		registry.add("spring.datasource.username", () -> "postgres");
		registry.add("spring.datasource.password", () -> "postgres");
	}
}
