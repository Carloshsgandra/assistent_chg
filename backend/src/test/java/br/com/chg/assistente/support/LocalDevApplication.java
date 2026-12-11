package br.com.chg.assistente.support;

import java.io.File;
import java.io.IOException;

import org.springframework.boot.SpringApplication;
import org.springframework.context.support.GenericApplicationContext;

import br.com.chg.assistente.AssistenteCgApplication;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;

/**
 * Executa a API localmente com um PostgreSQL embarcado e persistente (backend/.local-db), sem Docker
 * nem PostgreSQL instalado. Uso: ./mvnw spring-boot:test-run
 * Os dados sobrevivem entre execuções. Não usar em produção.
 */
public final class LocalDevApplication {

	private static final int PORT = 54329;

	private LocalDevApplication() {
	}

	public static void main(String[] args) throws IOException {
		File dataDir = new File(".local-db");
		EmbeddedPostgres pg = EmbeddedPostgres.builder()
			.setDataDirectory(dataDir)
			.setCleanDataDirectory(false)
			.setPort(PORT)
			.start();
		Runtime.getRuntime().addShutdownHook(new Thread(() -> {
			try {
				pg.close();
			}
			catch (IOException ignored) {
				// encerrando
			}
		}));
		// Propriedades de sistema têm precedência sobre application.yml e .env.
		System.setProperty("spring.datasource.url", pg.getJdbcUrl("postgres", "postgres"));
		System.setProperty("spring.datasource.username", "postgres");
		System.setProperty("spring.datasource.password", "postgres");
		// Em http://localhost o cookie Secure não seria aceito pelo navegador.
		System.setProperty("app.security.refresh-token.cookie-secure", "false");
		SpringApplication app = new SpringApplication(AssistenteCgApplication.class);
		if ("true".equals(System.getenv("DEV_SCRIPTED_AI"))) {
			// Só para testar a interface do assistente sem chave: roteiro fixo, sem IA.
			app.addInitializers(ctx -> ((GenericApplicationContext) ctx).registerBean(DevScriptedAiProvider.class,
					DevScriptedAiProvider::new, bd -> bd.setPrimary(true)));
		}
		app.run(args);
	}
}
