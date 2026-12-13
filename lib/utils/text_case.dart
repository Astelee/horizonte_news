/// Conversão de maiúsculas/minúsculas sem alterar tags nem parágrafos.
enum TextCaseMode { upper, lower, sentence }

class TextCase {
  TextCase._();

  static const _siglas = {
    'INSS', 'SUS', 'CE', 'PM', 'UPA', 'IBGE', 'TRE', 'STF', 'BR', 'SSPDS',
    'UECE', 'IFCE', 'ENEM', 'SINE', 'UBS', 'PRF', 'MPCE', 'TJCE'
  };

  // grupo 1: tag (nunca muda) | grupo 2: palavra | grupo 3: fim de frase
  static final _token =
      RegExp(r'(<[^>]*>)|(\p{L}+)|([.!?…\n])', unicode: true);

  /// Converte só o trecho [start, end) de [text].
  static String apply(
      String text, int start, int end, TextCaseMode mode) {
    var newSentence =
        RegExp(r'(^|[.!?…\n])(\s|<[^>]*>|["“(])*$')
            .hasMatch(text.substring(0, start));
    final out = text.substring(start, end).replaceAllMapped(_token, (m) {
      if (m[1] != null) return m[1]!;
      if (m[3] != null) {
        newSentence = true;
        return m[3]!;
      }
      final word = m[2]!;
      final first = newSentence;
      newSentence = false;
      switch (mode) {
        case TextCaseMode.upper:
          return word.toUpperCase();
        case TextCaseMode.lower:
          return word.toLowerCase();
        case TextCaseMode.sentence:
          if (_siglas.contains(word)) return word;
          // Só baixa palavras TODAS em maiúsculas; nomes como
          // "Horizonte" continuam como estão.
          var w = word == word.toUpperCase() ? word.toLowerCase() : word;
          if (first) w = w[0].toUpperCase() + w.substring(1);
          return w;
      }
    });
    return text.replaceRange(start, end, out);
  }
}