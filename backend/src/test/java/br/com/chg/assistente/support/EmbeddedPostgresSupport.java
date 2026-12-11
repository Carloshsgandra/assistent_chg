package br.com.chg.assistente.support;

import java.io.IOException;
import java.io.UncheckedIOException;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;

/**
 * PostgreSQL real (binários oficiais) iniciado uma vez por JVM de teste. Dispensa Docker.
 */
public final class EmbeddedPostgresSupport {

	private static EmbeddedPostgres instance;

	private EmbeddedPostgresSupport() {
	}

	public static synchronized EmbeddedPostgres get() {
		if (instance == null) {
			try {
				instance = EmbeddedPostgres.builder().start();
			}
			catch (IOException ex) {
				throw new UncheckedIOException("Falha ao iniciar PostgreSQL embarcado", ex);
			}
		}
		return instance;
	}
}
