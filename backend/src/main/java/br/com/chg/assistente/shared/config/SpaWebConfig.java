package br.com.chg.assistente.shared.config;

import java.io.IOException;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * Serve o frontend Angular empacotado em {@code classpath:/static/} (imagem Docker de produção).
 *
 * <p>Arquivos existentes são servidos direto. Qualquer outro caminho sem extensão, fora de {@code /api} e
 * {@code /actuator}, devolve o {@code index.html} para o roteador do Angular resolver (ex.: {@code /financas}).
 * Em desenvolvimento a pasta está vazia e nada muda: o frontend roda no {@code ng serve}.
 */
@Configuration
public class SpaWebConfig implements WebMvcConfigurer {

	private final String location;

	public SpaWebConfig(@Value("${app.frontend.location:classpath:/static/}") String location) {
		this.location = location;
	}

	@Override
	public void addResourceHandlers(ResourceHandlerRegistry registry) {
		registry.addResourceHandler("/**")
			.addResourceLocations(location)
			// Revalida sempre: os bundles têm hash no nome e o index.html precisa estar atualizado após um deploy.
			.setCacheControl(CacheControl.noCache())
			.resourceChain(true)
			.addResolver(new SpaFallbackResolver());
	}

	static final class SpaFallbackResolver extends PathResourceResolver {

		@Override
		protected Resource getResource(String resourcePath, Resource location) throws IOException {
			if (resourcePath.isEmpty() || resourcePath.endsWith("/")) {
				// Diretórios (inclusive a raiz) nunca são servidos como arquivo.
				return isClientRoute(resourcePath) ? super.getResource("index.html", location) : null;
			}
			Resource found = super.getResource(resourcePath, location);
			if (found != null) {
				return found;
			}
			if (!isClientRoute(resourcePath)) {
				return null;
			}
			return super.getResource("index.html", location);
		}

		static boolean isClientRoute(String path) {
			String lastSegment = path.substring(path.lastIndexOf('/') + 1);
			return !path.startsWith("api/") && !path.equals("api") && !path.startsWith("actuator")
					&& !lastSegment.contains(".");
		}
	}
}
