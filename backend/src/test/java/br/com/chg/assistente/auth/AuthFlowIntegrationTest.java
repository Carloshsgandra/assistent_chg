package br.com.chg.assistente.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import jakarta.servlet.http.Cookie;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.jayway.jsonpath.JsonPath;

import br.com.chg.assistente.support.IntegrationTest;

class AuthFlowIntegrationTest extends IntegrationTest {

	private static final String PASSWORD = "senha-forte-123";
	private static final AtomicInteger IP = new AtomicInteger(10);

	@Autowired
	MockMvc mvc;

	/** Cada teste usa um IP próprio para o limitador de tentativas não interferir entre testes. */
	private final String ip = "10.0.0." + IP.incrementAndGet();

	private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder builder, String body) {
		return builder.contentType(MediaType.APPLICATION_JSON).content(body).with(r -> {
			r.setRemoteAddr(ip);
			return r;
		});
	}

	private String uniqueEmail() {
		return "u" + UUID.randomUUID().toString().substring(0, 8) + "@Exemplo.com";
	}

	private MvcResult register(String email) throws Exception {
		return mvc.perform(json(post("/api/auth/register"),
				"""
				{"name":"Carlos","email":"%s","password":"%s"}
				""".formatted(email, PASSWORD)))
			.andExpect(status().isCreated())
			.andReturn();
	}

	private static String token(MvcResult result) throws Exception {
		return JsonPath.read(result.getResponse().getContentAsString(), "$.accessToken");
	}

	private static Cookie refreshCookie(MvcResult result) {
		Cookie cookie = result.getResponse().getCookie("cg_refresh");
		assertThat(cookie).as("cookie de refresh").isNotNull();
		return cookie;
	}

	@Test
	void registerReturnsTokenAndSecureHttpOnlyCookie() throws Exception {
		String email = uniqueEmail();
		MvcResult result = mvc.perform(json(post("/api/auth/register"),
				"""
				{"name":"  Carlos  ","email":"%s","password":"%s","timezone":"America/Recife"}
				""".formatted(email, PASSWORD)))
			.andExpect(status().isCreated())
			.andExpect(jsonPath("$.tokenType").value("Bearer"))
			.andExpect(jsonPath("$.user.email").value(email.toLowerCase()))
			.andExpect(jsonPath("$.user.name").value("Carlos"))
			.andExpect(jsonPath("$.user.timezone").value("America/Recife"))
			.andExpect(jsonPath("$.refreshToken").doesNotExist())
			.andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
			.andReturn();

		String setCookie = result.getResponse().getHeader(HttpHeaders.SET_COOKIE);
		assertThat(setCookie).contains("HttpOnly", "Secure", "SameSite=Strict", "Path=/api/auth");
	}

	@Test
	void duplicateEmailIsRejectedCaseInsensitive() throws Exception {
		String email = uniqueEmail();
		register(email);
		mvc.perform(json(post("/api/auth/register"),
				"""
				{"name":"Outro","email":"%s","password":"%s"}
				""".formatted(email.toUpperCase(), PASSWORD)))
			.andExpect(status().isConflict())
			.andExpect(jsonPath("$.code").value("EMAIL_IN_USE"));
	}

	@Test
	void registerValidatesInput() throws Exception {
		mvc.perform(json(post("/api/auth/register"), """
				{"name":"","email":"invalido","password":"curta"}
				"""))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
			.andExpect(jsonPath("$.errors.name").exists())
			.andExpect(jsonPath("$.errors.email").exists())
			.andExpect(jsonPath("$.errors.password").exists());
	}

	@Test
	void registerRejectsInvalidTimezone() throws Exception {
		mvc.perform(json(post("/api/auth/register"),
				"""
				{"name":"C","email":"%s","password":"%s","timezone":"Lua/Base"}
				""".formatted(uniqueEmail(), PASSWORD)))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.code").value("INVALID_TIMEZONE"));
	}

	@Test
	void malformedJsonReturns400() throws Exception {
		mvc.perform(json(post("/api/auth/login"), "{nao é json"))
			.andExpect(status().isBadRequest());
	}

	@Test
	void loginWithWrongPasswordFailsAndUnknownEmailLooksTheSame() throws Exception {
		String email = uniqueEmail();
		register(email);
		mvc.perform(json(post("/api/auth/login"), """
				{"email":"%s","password":"errada-errada"}
				""".formatted(email)))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
		mvc.perform(json(post("/api/auth/login"), """
				{"email":"ninguem@exemplo.com","password":"errada-errada"}
				"""))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
	}

	@Test
	void loginIsRateLimitedAfterRepeatedFailures() throws Exception {
		String email = uniqueEmail();
		register(email);
		for (int i = 0; i < 5; i++) {
			mvc.perform(json(post("/api/auth/login"), """
					{"email":"%s","password":"errada-errada"}
					""".formatted(email))).andExpect(status().isUnauthorized());
		}
		// Bloqueado mesmo com a senha correta enquanto a janela não expira.
		mvc.perform(json(post("/api/auth/login"), """
				{"email":"%s","password":"%s"}
				""".formatted(email, PASSWORD)))
			.andExpect(status().isTooManyRequests())
			.andExpect(jsonPath("$.code").value("TOO_MANY_ATTEMPTS"));
	}

	@Test
	void protectedEndpointsRequireValidToken() throws Exception {
		mvc.perform(get("/api/users/me")).andExpect(status().isUnauthorized());
		mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, "Bearer abc.def.ghi"))
			.andExpect(status().isUnauthorized());
	}

	@Test
	void loginThenAccessProfileAndUpdateIt() throws Exception {
		String email = uniqueEmail();
		register(email);
		MvcResult login = mvc.perform(json(post("/api/auth/login"), """
				{"email":"  %s ","password":"%s"}
				""".formatted(email.toUpperCase(), PASSWORD)))
			.andExpect(status().isOk())
			.andReturn();
		String bearer = "Bearer " + token(login);

		mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.email").value(email.toLowerCase()))
			.andExpect(jsonPath("$.timezone").value("America/Sao_Paulo"));

		mvc.perform(json(patch("/api/users/me"), """
				{"name":"Carlos Gandra","timezone":"Europe/Lisbon"}
				""").header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.name").value("Carlos Gandra"))
			.andExpect(jsonPath("$.timezone").value("Europe/Lisbon"));

		mvc.perform(json(patch("/api/users/me"), """
				{"name":"","timezone":"Europe/Lisbon"}
				""").header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isBadRequest())
			.andExpect(jsonPath("$.errors.name").exists());
	}

	@Test
	void refreshRotatesTokenAndDetectsReuse() throws Exception {
		MvcResult registered = register(uniqueEmail());
		Cookie first = refreshCookie(registered);

		MvcResult refreshed = mvc.perform(post("/api/auth/refresh").cookie(first))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.accessToken").isNotEmpty())
			.andReturn();
		Cookie second = refreshCookie(refreshed);
		assertThat(second.getValue()).isNotEqualTo(first.getValue());

		// Reapresentar o token antigo revoga a família inteira, inclusive o token novo.
		mvc.perform(post("/api/auth/refresh").cookie(first))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("SESSION_REVOKED"));
		mvc.perform(post("/api/auth/refresh").cookie(second))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("SESSION_REVOKED"));
	}

	@Test
	void refreshWithoutCookieFails() throws Exception {
		mvc.perform(post("/api/auth/refresh"))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("NO_SESSION"));
		mvc.perform(post("/api/auth/refresh").cookie(new Cookie("cg_refresh", "inexistente")))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("INVALID_SESSION"));
	}

	@Test
	void logoutRevokesSessionAndClearsCookie() throws Exception {
		MvcResult registered = register(uniqueEmail());
		Cookie cookie = refreshCookie(registered);

		MvcResult logout = mvc.perform(post("/api/auth/logout").cookie(cookie))
			.andExpect(status().isNoContent())
			.andReturn();
		assertThat(logout.getResponse().getHeader(HttpHeaders.SET_COOKIE)).contains("Max-Age=0");

		mvc.perform(post("/api/auth/refresh").cookie(cookie)).andExpect(status().isUnauthorized());
	}

	@Test
	void changePasswordRevokesOtherSessionsAndRequiresCurrentPassword() throws Exception {
		String email = uniqueEmail();
		MvcResult registered = register(email);
		String bearer = "Bearer " + token(registered);
		Cookie oldSession = refreshCookie(registered);

		mvc.perform(json(post("/api/auth/password"), """
				{"currentPassword":"incorreta-123","newPassword":"nova-senha-456"}
				""").header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isForbidden())
			.andExpect(jsonPath("$.code").value("INVALID_PASSWORD"));

		MvcResult changed = mvc.perform(json(post("/api/auth/password"), """
				{"currentPassword":"%s","newPassword":"nova-senha-456"}
				""".formatted(PASSWORD)).header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isOk())
			.andReturn();
		Cookie newSession = refreshCookie(changed);

		mvc.perform(post("/api/auth/refresh").cookie(oldSession)).andExpect(status().isUnauthorized());
		mvc.perform(post("/api/auth/refresh").cookie(newSession)).andExpect(status().isOk());

		mvc.perform(json(post("/api/auth/login"), """
				{"email":"%s","password":"%s"}
				""".formatted(email, PASSWORD))).andExpect(status().isUnauthorized());
		mvc.perform(json(post("/api/auth/login"), """
				{"email":"%s","password":"nova-senha-456"}
				""".formatted(email))).andExpect(status().isOk());
	}

	@Test
	void logoutAllRevokesEverySession() throws Exception {
		String email = uniqueEmail();
		MvcResult a = register(email);
		MvcResult b = mvc.perform(json(post("/api/auth/login"), """
				{"email":"%s","password":"%s"}
				""".formatted(email, PASSWORD))).andExpect(status().isOk()).andReturn();

		mvc.perform(get("/api/auth/sessions").header(HttpHeaders.AUTHORIZATION, "Bearer " + token(a)))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.length()").value(2));

		mvc.perform(post("/api/auth/logout-all").header(HttpHeaders.AUTHORIZATION, "Bearer " + token(b)))
			.andExpect(status().isNoContent());

		mvc.perform(post("/api/auth/refresh").cookie(refreshCookie(a))).andExpect(status().isUnauthorized());
		mvc.perform(post("/api/auth/refresh").cookie(refreshCookie(b))).andExpect(status().isUnauthorized());
	}

	@Test
	void exportAndDeleteAccount() throws Exception {
		String email = uniqueEmail();
		MvcResult registered = register(email);
		String bearer = "Bearer " + token(registered);

		mvc.perform(get("/api/users/me/export").header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isOk())
			.andExpect(header().string(HttpHeaders.CONTENT_DISPOSITION,
					"attachment; filename=\"assistente-cg-dados.json\""))
			.andExpect(jsonPath("$.formatVersion").value(1))
			.andExpect(jsonPath("$.profile.email").value(email.toLowerCase()))
			.andExpect(jsonPath("$.activeSessions.length()").value(1));

		mvc.perform(json(delete("/api/users/me"), """
				{"password":"errada-errada"}
				""").header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isForbidden());

		mvc.perform(json(delete("/api/users/me"), """
				{"password":"%s"}
				""".formatted(PASSWORD)).header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isNoContent());

		// Token ainda não expirado, mas a conta não existe mais.
		mvc.perform(get("/api/users/me").header(HttpHeaders.AUTHORIZATION, bearer))
			.andExpect(status().isUnauthorized())
			.andExpect(jsonPath("$.code").value("ACCOUNT_NOT_FOUND"));
		mvc.perform(post("/api/auth/refresh").cookie(refreshCookie(registered)))
			.andExpect(status().isUnauthorized());
		mvc.perform(json(post("/api/auth/login"), """
				{"email":"%s","password":"%s"}
				""".formatted(email, PASSWORD))).andExpect(status().isUnauthorized());
	}

	@Test
	void publicConfigAndHealthAreReachable() throws Exception {
		mvc.perform(get("/api/auth/config"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.registrationEnabled").value(true));
		mvc.perform(get("/actuator/health"))
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.status").value("UP"));
	}
}
