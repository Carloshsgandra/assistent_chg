package br.com.chg.assistente.shared.config;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.List;
import java.util.Map;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.DelegatingRequestMatcherHeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import jakarta.servlet.http.HttpServletRequest;

import com.nimbusds.jose.jwk.source.ImmutableSecret;

@Configuration
public class SecurityConfig {

	private static final int MIN_SECRET_BYTES = 32;

	private static final String CSP_HEADER = "Content-Security-Policy";

	/** Respostas da API não carregam nada. */
	static final String API_CSP = "default-src 'none'; frame-ancestors 'none'";

	/**
	 * Páginas do frontend. O hash libera só o {@code onload="this.media='all'"} que o build do Angular gera para
	 * carregar o CSS sem bloquear; estilos inline são exigidos pelo Angular (estilos de componente).
	 */
	static final String FRONTEND_CSP = "default-src 'self'; script-src 'self' 'unsafe-hashes' "
			+ "'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='; style-src 'self' 'unsafe-inline'; "
			+ "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; "
			+ "base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

	private final SecurityProperties properties;

	public SecurityConfig(SecurityProperties properties) {
		this.properties = properties;
	}

	@Bean
	SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
		http
			// API stateless com Bearer token; o único cookie (refresh) é HttpOnly + SameSite=Strict.
			.csrf(csrf -> csrf.disable())
			.cors(Customizer.withDefaults())
			.sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
			.authorizeHttpRequests(auth -> auth
				.requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/login", "/api/auth/refresh",
						"/api/auth/logout")
				.permitAll()
				.requestMatchers(HttpMethod.GET, "/api/auth/config").permitAll()
				.requestMatchers("/actuator/health", "/error").permitAll()
				// Widget/atalho: autenticado no próprio controller pela chave do cabeçalho X-Atalho-Key.
				.requestMatchers(HttpMethod.GET, "/api/quick/overview").permitAll()
				.requestMatchers(HttpMethod.POST, "/api/quick/entries").permitAll()
				// Arquivos do frontend e rotas do Angular (só existem na imagem de produção); nunca /api.
				.requestMatchers(SecurityConfig::isFrontendRequest).permitAll()
				.anyRequest().authenticated())
			.oauth2ResourceServer(oauth -> oauth.jwt(Customizer.withDefaults()))
			.headers(h -> h
				.addHeaderWriter(new DelegatingRequestMatcherHeaderWriter(SecurityConfig::isFrontendRequest,
						new StaticHeadersWriter(CSP_HEADER, FRONTEND_CSP)))
				.addHeaderWriter(new DelegatingRequestMatcherHeaderWriter(
						request -> !isFrontendRequest(request), new StaticHeadersWriter(CSP_HEADER, API_CSP)))
				.referrerPolicy(r -> r.policy(
						org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER)));
		return http.build();
	}

	/** GET fora de /api, /actuator e /error: arquivos estáticos e rotas do Angular. */
	static boolean isFrontendRequest(HttpServletRequest request) {
		if (!HttpMethod.GET.matches(request.getMethod()) && !HttpMethod.HEAD.matches(request.getMethod())) {
			return false;
		}
		String path = request.getRequestURI().substring(request.getContextPath().length());
		return !(path.equals("/api") || path.startsWith("/api/") || path.startsWith("/actuator")
				|| path.startsWith("/error"));
	}

	@Bean
	SecretKey jwtSigningKey() {
		String secret = properties.jwt().secret();
		if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < MIN_SECRET_BYTES) {
			throw new IllegalStateException(
					"APP_JWT_SECRET ausente ou curto demais (mínimo " + MIN_SECRET_BYTES
							+ " bytes). Gere um com: openssl rand -base64 48");
		}
		return new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
	}

	@Bean
	JwtEncoder jwtEncoder(SecretKey jwtSigningKey) {
		return new NimbusJwtEncoder(new ImmutableSecret<>(jwtSigningKey));
	}

	@Bean
	JwtDecoder jwtDecoder(SecretKey jwtSigningKey) {
		NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(jwtSigningKey)
			.macAlgorithm(MacAlgorithm.HS256)
			.build();
		decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer(properties.jwt().issuer()));
		return decoder;
	}

	@Bean
	PasswordEncoder passwordEncoder() {
		// Delegating permite migrar para outro algoritmo (ex.: argon2) sem invalidar hashes antigos.
		return new DelegatingPasswordEncoder("bcrypt", Map.of("bcrypt", new BCryptPasswordEncoder(12)));
	}

	@Bean
	CorsConfigurationSource corsConfigurationSource() {
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		List<String> origins = properties.corsAllowedOrigins();
		if (!origins.isEmpty()) {
			CorsConfiguration config = new CorsConfiguration();
			config.setAllowedOrigins(origins);
			config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE"));
			config.setAllowedHeaders(List.of("Authorization", "Content-Type"));
			config.setAllowCredentials(true);
			source.registerCorsConfiguration("/api/**", config);
		}
		return source;
	}

	@Bean
	Clock clock() {
		return Clock.systemUTC();
	}
}
