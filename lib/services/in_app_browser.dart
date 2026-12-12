import 'package:url_launcher/url_launcher.dart';

import '../config/app_links_config.dart';

/// Abre páginas do portal no navegador interno do app (Chrome Custom Tabs no
/// Android), sem sair da experiência do Horizonte News.
///
/// O Custom Tab mostra o título da página e tem botão de fechar, que devolve o
/// usuário exatamente à tela do app de onde veio. Só usa o navegador externo se
/// o dispositivo não tiver nenhum navegador com suporte a abas internas.
class InAppBrowser {
  InAppBrowser._();

  /// Retorna `true` se a página foi aberta.
  static Future<bool> open(String url) async {
    final uri = Uri.parse(url);
    try {
      if (await launchUrl(
        uri,
        mode: LaunchMode.inAppBrowserView,
        browserConfiguration: const BrowserConfiguration(showTitle: true),
      )) {
        return true;
      }
      return await launchUrl(uri, mode: LaunchMode.platformDefault);
    } catch (_) {
      return false;
    }
  }

  static Future<bool> openTerms() => open(AppLinksConfig.termosUrl);

  static Future<bool> openPrivacy() => open(AppLinksConfig.privacidadeUrl);
}