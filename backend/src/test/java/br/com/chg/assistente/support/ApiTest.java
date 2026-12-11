package br.com.chg.assistente.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.jayway.jsonpath.JsonPath;

/** Base para testes de API autenticada: cria um usuário novo por teste e oferece atalhos de requisição. */
public abstract class ApiTest extends IntegrationTest {

	@Autowired
	protected MockMvc mvc;

	protected String register() throws Exception {
		return register("America/Sao_Paulo");
	}

	protected String register(String timezone) throws Exception {
		String email = "u" + UUID.randomUUID().toString().substring(0, 10) + "@exemplo.test";
		String body = mvc
			.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
					{"name":"Teste","email":"%s","password":"senha-forte-123","timezone":"%s"}
					""".formatted(email, timezone)))
			.andExpect(status().isCreated())
			.andReturn()
			.getResponse()
			.getContentAsString();
		return "Bearer " + JsonPath.read(body, "$.accessToken");
	}

	protected ResultActions call(String token, MockHttpServletRequestBuilder builder) throws Exception {
		return mvc.perform(builder.header(HttpHeaders.AUTHORIZATION, token));
	}

	protected ResultActions call(String token, MockHttpServletRequestBuilder builder, String json) throws Exception {
		return mvc.perform(
				builder.header(HttpHeaders.AUTHORIZATION, token).contentType(MediaType.APPLICATION_JSON).content(json));
	}

	protected static String read(ResultActions result, String path) throws Exception {
		Object value = JsonPath.read(result.andReturn().getResponse().getContentAsString(), path);
		return String.valueOf(value);
	}
}
