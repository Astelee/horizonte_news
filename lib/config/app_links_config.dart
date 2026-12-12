/// Domínio oficial do portal usado nos links compartilhados.
/// Precisa ser o mesmo host do AndroidManifest.xml e do assetlinks.json.
class AppLinksConfig {
  static const String host = 'horizontenews.app.br';

  static String noticiaUrl(String postId) => 'https://$host/noticia/$postId';

  /// Termos de Uso e Política de Privacidade: páginas oficiais do portal.
  /// O texto vive em um único lugar (public/portal/js/legal-content.js) e o app
  /// apenas abre estas URLs, então site e app sempre exibem a mesma versão.
  static const String termosPath = '/termos';
  static const String privacidadePath = '/privacidade';

  static String get termosUrl => 'https://$host$termosPath';
  static String get privacidadeUrl => 'https://$host$privacidadePath';
}