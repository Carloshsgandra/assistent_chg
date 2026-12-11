package br.com.chg.assistente.desktop;

import java.awt.Desktop;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.context.event.ApplicationReadyEvent;

import br.com.chg.assistente.AssistenteCgApplication;
import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;

/**
 * Versão "de computador" (perfil Maven desktop): um único .jar com a API, as telas e um PostgreSQL
 * embarcado. Não precisa de Docker nem de PostgreSQL instalado; só do Java 21.
 *
 * Os dados ficam em ~/AssistenteCG (no Windows, C:\Users\VOCE\AssistenteCG), ou na pasta passada em
 * -Dassistente.dados=... Lá também ficam o segredo dos tokens (gerado na primeira execução) e o
 * config.properties opcional (porta, chaves da IA e do Telegram).
 *
 * Uso pessoal, só em localhost. Para servidor, use a imagem Docker.
 */
public final class DesktopApplication {

	private static final int DEFAULT_DB_PORT = 54330;

	private DesktopApplication() {
	}

	public static void main(String[] args) throws IOException {
		Path dataDir = Path.of(System.getProperty("assistente.dados",
				Path.of(System.getProperty("user.home"), "AssistenteCG").toString()));
		Files.createDirectories(dataDir);
		Path configFile = dataDir.resolve("config.properties");

		int dbPort = Integer.getInteger("assistente.db-porta", DEFAULT_DB_PORT);
		EmbeddedPostgres pg = EmbeddedPostgres.builder()
			.setDataDirectory(dataDir.resolve("db").toFile())
			.setCleanDataDirectory(false)
			.setPort(dbPort)
			.start();
		Runtime.getRuntime().addShutdownHook(new Thread(() -> {
			try {
				pg.close();
			}
			catch (IOException ignored) {
				// encerrando
			}
		}));

		// Propriedades de sistema: o banco é sempre o embarcado e o segredo é sempre o local.
		System.setProperty("spring.datasource.url", pg.getJdbcUrl("postgres", "postgres"));
		System.setProperty("spring.datasource.username", "postgres");
		System.setProperty("spring.datasource.password", "postgres");
		System.setProperty("app.security.jwt.secret", jwtSecret(dataDir));

		SpringApplication app = new SpringApplication(AssistenteCgApplication.class);
		app.setHeadless(false);
		// Padrões que o config.properties pode sobrescrever.
		app.setDefaultProperties(Map.of(
				"spring.config.import", "optional:file:" + configFile.toAbsolutePath(),
				"server.port", "8081",
				"server.address", "127.0.0.1",
				// Em http://localhost o navegador não aceitaria o cookie Secure.
				"app.security.refresh-token.cookie-secure", "false"));
		app.addListeners((ApplicationReadyEvent event) -> openBrowser(event));
		app.run(args);
	}

	private static String jwtSecret(Path dataDir) throws IOException {
		Path file = dataDir.resolve("segredo-tokens.txt");
		if (Files.exists(file)) {
			return Files.readString(file, StandardCharsets.UTF_8).trim();
		}
		byte[] bytes = new byte[48];
		new SecureRandom().nextBytes(bytes);
		String secret = Base64.getEncoder().encodeToString(bytes);
		Files.writeString(file, secret, StandardCharsets.UTF_8);
		try {
			Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("rw-------"));
		}
		catch (UnsupportedOperationException ignored) {
			// Windows: a pasta do usuário já é privada.
		}
		return secret;
	}

	private static void openBrowser(ApplicationReadyEvent event) {
		String port = event.getApplicationContext().getEnvironment().getProperty("local.server.port", "8081");
		String url = "http://localhost:" + port;
		System.out.println();
		System.out.println("Assistente CG no ar: " + url + "  (feche esta janela para encerrar)");
		if (!Boolean.getBoolean("assistente.sem-navegador") && Desktop.isDesktopSupported()
				&& Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
			try {
				Desktop.getDesktop().browse(URI.create(url));
			}
			catch (IOException | UnsupportedOperationException ignored) {
				// Sem navegador: o endereço já foi impresso.
			}
		}
	}
}
