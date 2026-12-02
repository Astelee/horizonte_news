import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

/// Logo animado "HN" da tela de login.
///
/// Tudo é desenhado por UM único CustomPainter (sem imagens, sem pacotes),
/// dirigido por um Ticker. Camadas, de trás para frente:
///  1. brilho ambiente que "respira" (e acende nos relâmpagos);
///  2. anéis de energia girando + faíscas em órbita + onda de choque;
///  3. línguas de fogo atrás das letras;
///  4. letras H e N com gradiente de fogo, núcleo quente e brilho que varre;
///  5. descargas elétricas serpenteando pelas letras;
///  6. relâmpagos que caem do anel até as letras;
///  7. brasas e faíscas subindo.
///
/// O desenho é "sem estado": cada quadro é função só do tempo [t], então não
/// há listas de partículas para atualizar nem lixo para o coletor.
/// Respeita "reduzir animações" do sistema (mostra um quadro estático).
class HnFireLogo extends StatefulWidget {
  const HnFireLogo({Key? key, this.width = 200}) : super(key: key);

  /// Largura em pixels lógicos. A altura é 75% disso.
  final double width;

  @override
  State<HnFireLogo> createState() => _HnFireLogoState();
}

class _HnFireLogoState extends State<HnFireLogo>
    with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  final ValueNotifier<double> _time = ValueNotifier<double>(0);
  bool _reduceMotion = false;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker((elapsed) {
      _time.value = elapsed.inMicroseconds / 1000000.0;
    })
      ..start();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduce = MediaQuery.maybeOf(context)?.disableAnimations ?? false;
    if (reduce != _reduceMotion) {
      _reduceMotion = reduce;
      if (reduce) {
        _ticker.stop();
        _time.value = 3.1; // um quadro estático bonito
      } else if (!_ticker.isActive) {
        _ticker.start();
      }
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    _time.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final w = widget.width;
    return Semantics(
      label: 'Horizonte News',
      image: true,
      child: RepaintBoundary(
        child: SizedBox(
          width: w,
          height: w * 0.75,
          child: CustomPaint(painter: _HnFirePainter(_time, w / 200.0)),
        ),
      ),
    );
  }
}

// ════════════════════════════════════════════════════════════════════
// PINTOR
// ════════════════════════════════════════════════════════════════════

class _Ember {
  const _Ember({
    required this.x,
    required this.y,
    required this.rise,
    required this.period,
    required this.offset,
    required this.size,
    required this.freq,
    required this.amp,
    required this.phase,
    required this.drift,
    required this.spark,
  });

  final double x, y, rise, period, offset, size, freq, amp, phase, drift;
  final bool spark;
}

class _Anchor {
  const _Anchor(this.pos, this.size);
  final Offset pos;
  final double size; // 0..1 — tamanho relativo da chama
}

class _Bolt {
  const _Bolt(this.main, this.branches, this.intensity);
  final List<Offset> main;
  final List<List<Offset>> branches;
  final double intensity;
}

class _HnFirePainter extends CustomPainter {
  _HnFirePainter(this.time, this.scale) : super(repaint: time);

  final ValueNotifier<double> time;
  final double scale;

  // ── Geometria (espaço de desenho 200 x 150) ───────────────────────
  static const double _cx = 100;
  static const double _cy = 75;
  static const double _lw = 38; // largura de cada letra
  static const double _gap = 10; // espaço entre H e N
  static const double _lh = 56; // altura das letras
  static const double _stroke = 9; // espessura do traço
  static const double _totalW = 2 * _lw + _gap;
  static const double _lx = _cx - _totalW / 2; // borda esquerda
  static const double _top = _cy - _lh / 2;
  static const double _bot = _cy + _lh / 2;
  static const Offset _c = Offset(_cx, _cy);
  static const double _ringR = 66;

  static const Color _orange = Color(0xFFFF6B00);
  static const Color _red = Color(0xFFE53935);
  static const Color _yellow = Color(0xFFFFD54F);
  static const Color _cream = Color(0xFFFFF3C4);
  static const Color _electric = Color(0xFF7FD6FF);

  // Traços das letras (polilinhas).
  static final List<List<Offset>> _strokes = () {
    const hl = _lx;
    const hr = _lx + _lw;
    const nl = _lx + _lw + _gap;
    const nr = _lx + 2 * _lw + _gap;
    return <List<Offset>>[
      const [Offset(hl, _top), Offset(hl, _bot)], // H esquerda
      const [Offset(hr, _top), Offset(hr, _bot)], // H direita
      const [Offset(hl, _cy), Offset(hr, _cy)], // H travessa
      const [
        Offset(nl, _bot),
        Offset(nl, _top),
        Offset(nr, _bot),
        Offset(nr, _top),
      ], // N inteiro
    ];
  }();

  static final Path _letters = () {
    final p = Path();
    for (final s in _strokes) {
      p.moveTo(s.first.dx, s.first.dy);
      for (final pt in s.skip(1)) {
        p.lineTo(pt.dx, pt.dy);
      }
    }
    return p;
  }();

  // Onde nascem as chamas (pontas das letras, diagonal do N, travessa do H).
  static final List<_Anchor> _anchors = () {
    const hl = _lx;
    const hr = _lx + _lw;
    const nl = _lx + _lw + _gap;
    const nr = _lx + 2 * _lw + _gap;
    final list = <_Anchor>[
      const _Anchor(Offset(hl, _top + 2), 1.0),
      const _Anchor(Offset(hr, _top + 2), 1.0),
      const _Anchor(Offset(nl, _top + 2), 1.0),
      const _Anchor(Offset(nr, _top + 2), 1.0),
    ];
    for (final f in const [0.2, 0.4, 0.6, 0.8]) {
      list.add(_Anchor(
        Offset(ui.lerpDouble(nl, nr, f)!, ui.lerpDouble(_top, _bot, f)! - 2),
        0.75,
      ));
    }
    for (final f in const [0.3, 0.7]) {
      list.add(_Anchor(Offset(ui.lerpDouble(hl, hr, f)!, _cy - 2), 0.65));
    }
    return list;
  }();

  static final List<_Ember> _embers = List.generate(44, (i) {
    final r = math.Random(i * 6151 + 17);
    final spark = i % 6 == 0;
    return _Ember(
      x: _lx - 4 + r.nextDouble() * (_totalW + 8),
      y: _top - 2 + r.nextDouble() * r.nextDouble() * 40,
      rise: (spark ? 46 : 34) + r.nextDouble() * 44,
      period: spark ? 0.9 + r.nextDouble() * 0.8 : 1.6 + r.nextDouble() * 1.9,
      offset: r.nextDouble(),
      size: spark ? 1.1 : 1.3 + r.nextDouble() * 2.1,
      freq: 1.0 + r.nextDouble() * 2.0,
      amp: 3 + r.nextDouble() * 9,
      phase: r.nextDouble() * math.pi * 2,
      drift: (r.nextDouble() - 0.5) * 14,
      spark: spark,
    );
  });

  // ── Util ──────────────────────────────────────────────────────────
  static double _noise(double x) =>
      (math.sin(x * 1.7) + math.sin(x * 2.9 + 1.3) + math.sin(x * 4.3 + 2.1)) /
      3;

  static Color _a(Color c, double opacity) =>
      c.withOpacity(opacity.clamp(0.0, 1.0).toDouble());

  // ── Quadro ────────────────────────────────────────────────────────
  @override
  void paint(Canvas canvas, Size size) {
    final t = time.value;
    canvas.save();
    canvas.scale(scale);

    // "Acender": nos primeiros ~1,6 s o fogo cresce.
    final ignite = Curves.easeOutCubic.transform((t / 1.6).clamp(0.0, 1.0));
    final bolt = _boltAt(t);
    final flash = bolt?.intensity ?? 0.0;

    _paintAmbient(canvas, t, ignite, flash);
    _paintRings(canvas, t, ignite, flash);
    _paintFlames(canvas, t, ignite);
    _paintLetters(canvas, t, ignite, flash);
    _paintCrackle(canvas, t, ignite);
    if (bolt != null) _paintBolt(canvas, bolt);
    _paintEmbers(canvas, t, ignite);

    canvas.restore();
  }

  // 1. Brilho ambiente ────────────────────────────────────────────────
  void _paintAmbient(Canvas canvas, double t, double ignite, double flash) {
    final breathe = 0.5 + 0.5 * math.sin(t * 2.1);
    final r = 78 + 6 * breathe;
    final rect = Rect.fromCircle(center: _c, radius: r);
    final paint = Paint()
      ..blendMode = BlendMode.plus
      ..shader = RadialGradient(
        colors: [
          _a(_orange, (0.34 + 0.12 * breathe + 0.30 * flash) * ignite),
          _a(_red, (0.13 + 0.10 * flash) * ignite),
          _a(_red, 0),
        ],
        stops: const [0.0, 0.55, 1.0],
      ).createShader(rect);
    canvas.drawCircle(_c, r, paint);
  }

  // 2. Anéis, órbitas e onda de choque ───────────────────────────────
  void _paintRings(Canvas canvas, double t, double ignite, double flash) {
    final rot = t * 0.9;

    // Anel base, bem sutil.
    canvas.drawCircle(
      _c,
      _ringR,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 0.8
        ..color = _a(_orange, (0.18 + 0.25 * flash) * ignite),
    );

    // Anel com gradiente girando.
    final ringRect = Rect.fromCircle(center: _c, radius: _ringR);
    canvas.drawCircle(
      _c,
      _ringR,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeWidth = 1.9 * ignite
        ..shader = SweepGradient(
          colors: const [
            Color(0x00FF6B00),
            Color(0xE6FF6B00),
            Color(0xFFFFD54F),
            Color(0x00FF6B00),
            Color(0x00FF6B00),
          ],
          stops: const [0.0, 0.3, 0.5, 0.62, 1.0],
          transform: GradientRotation(rot),
        ).createShader(ringRect),
    );

    // Anel tracejado girando ao contrário.
    final dashRect = Rect.fromCircle(center: _c, radius: 58);
    final dash = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 1.4
      ..color = _a(const Color(0xFFFF8A3D), 0.38 * ignite);
    const dashes = 14;
    for (var i = 0; i < dashes; i++) {
      final start = -t * 0.6 + i * (math.pi * 2 / dashes);
      canvas.drawArc(dashRect, start, 0.2, false, dash);
    }

    // Faíscas em órbita, com rastro.
    final spark = Paint()..blendMode = BlendMode.plus;
    for (var k = 0; k < 3; k++) {
      final head = rot + k * (math.pi * 2 / 3);
      for (var j = 0; j < 10; j++) {
        final ang = head - j * 0.07;
        final f = 1 - j / 10;
        spark.color = _a(_yellow, 0.85 * f * ignite);
        canvas.drawCircle(
          _c + Offset(math.cos(ang), math.sin(ang)) * _ringR,
          0.5 + 2.2 * f,
          spark,
        );
      }
      final glow = Paint()
        ..blendMode = BlendMode.plus
        ..color = _a(_orange, 0.7 * ignite)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 3);
      canvas.drawCircle(
        _c + Offset(math.cos(head), math.sin(head)) * _ringR,
        4.5,
        glow,
      );
    }

    // Onda de choque a cada 3,2 s.
    if (t > 1.2) {
      final u = (t % 3.2) / 3.2;
      final eased = Curves.easeOut.transform(u);
      canvas.drawCircle(
        _c,
        28 + 52 * eased,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.6 * (1 - u) + 0.3
          ..blendMode = BlendMode.plus
          ..color = _a(_orange, 0.38 * math.pow(1 - u, 2).toDouble()),
      );
    }
  }

  // 3. Chamas atrás das letras ───────────────────────────────────────
  void _paintFlames(Canvas canvas, double t, double ignite) {
    for (var i = 0; i < _anchors.length; i++) {
      final a = _anchors[i];
      final n = _noise(t * 3.1 + i * 7.3);
      final n2 = _noise(t * 5.3 + i * 3.1 + 11);
      final hf = (10 + 16 * a.size) * (0.82 + 0.3 * n) * ignite;
      if (hf < 1) continue;
      final wf = 3.4 + 2.4 * a.size;
      final sway = n2 * 3.6;
      final x = a.pos.dx;
      final y = a.pos.dy;

      canvas.drawPath(
        _flamePath(x, y, wf, hf, sway),
        Paint()
          ..blendMode = BlendMode.plus
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2.2)
          ..shader = ui.Gradient.linear(
            Offset(x, y),
            Offset(x, y - hf),
            [
              _a(_orange, 0.85),
              _a(_red, 0.45),
              _a(_red, 0.0),
            ],
            const [0.0, 0.55, 1.0],
          ),
      );
      canvas.drawPath(
        _flamePath(x, y, wf * 0.55, hf * 0.62, sway * 0.6),
        Paint()
          ..blendMode = BlendMode.plus
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 1.2)
          ..shader = ui.Gradient.linear(
            Offset(x, y),
            Offset(x, y - hf * 0.62),
            [
              _a(_yellow, 0.9),
              _a(_cream, 0.0),
            ],
          ),
      );
    }
  }

  static Path _flamePath(double x, double y, double w, double h, double sway) {
    return Path()
      ..moveTo(x - w, y)
      ..quadraticBezierTo(x - w * 0.9, y - h * 0.5, x + sway, y - h)
      ..quadraticBezierTo(x + w * 0.9, y - h * 0.5, x + w, y)
      ..close();
  }

  // 4. Letras ─────────────────────────────────────────────────────────
  void _paintLetters(Canvas canvas, double t, double ignite, double flash) {
    final flick = 0.88 + 0.12 * math.sin(t * 19) * math.sin(t * 5.7 + 1);
    final bounds =
        Rect.fromLTWH(_lx - 14, _top - 14, _totalW + 28, _lh + 28);

    Paint stroke(double w) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..strokeWidth = w;

    // Brilho largo (laranja) e muito largo (vermelho).
    canvas.drawPath(
      _letters,
      stroke(_stroke + 12)
        ..blendMode = BlendMode.plus
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 9)
        ..color = _a(_orange, (0.55 * flick + 0.35 * flash) * ignite),
    );
    canvas.drawPath(
      _letters,
      stroke(_stroke + 22)
        ..blendMode = BlendMode.plus
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 16)
        ..color = _a(_red, (0.30 + 0.25 * flash) * ignite),
    );

    // Corpo + núcleo + brilho que varre, numa camada só (fade-in).
    canvas.saveLayer(
      bounds.inflate(10),
      Paint()..color = Color.fromRGBO(255, 255, 255, ignite),
    );

    canvas.drawPath(
      _letters,
      stroke(_stroke)
        ..shader = ui.Gradient.linear(
          Offset(_cx, _top),
          Offset(_cx, _bot),
          const [
            Color(0xFFFFF0A8),
            Color(0xFFFFB300),
            Color(0xFFFF6B00),
            Color(0xFFD32F00),
          ],
          const [0.0, 0.28, 0.62, 1.0],
        ),
    );

    // Núcleo quente.
    canvas.drawPath(
      _letters,
      stroke(3.0)
        ..color = _a(
          Color.lerp(_yellow, Colors.white, 0.55)!,
          0.55 * flick + 0.35 * flash,
        ),
    );

    // Brilho que varre as letras (srcATop: só aparece sobre as letras).
    final p = ((t % 3.8) / 1.8).clamp(0.0, 1.0).toDouble();
    if (p < 1.0) {
      final x = ui.lerpDouble(_lx - 30, _lx + _totalW + 30, p)!;
      final band = Rect.fromLTWH(x - 20, _top - 14, 40, _lh + 28);
      canvas.drawRect(
        band,
        Paint()
          ..blendMode = BlendMode.srcATop
          ..shader = const LinearGradient(
            colors: [
              Color(0x00FFFFFF),
              Color(0xCCFFF3C4),
              Color(0x00FFFFFF),
            ],
          ).createShader(band),
      );
    }

    canvas.restore();
  }

  // 5. Descargas elétricas nas letras ───────────────────────────────
  void _paintCrackle(Canvas canvas, double t, double ignite) {
    if (ignite < 0.5) return;
    final frame = (t * 22).floor();
    final rnd = math.Random(frame * 977 + 13);

    final core = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.1
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..color = _a(_cream, 0.6 * ignite);
    final halo = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 3
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..blendMode = BlendMode.plus
      ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 2)
      ..color = _a(_electric, 0.22 * ignite);

    for (final s in _strokes) {
      if (rnd.nextDouble() > 0.65) continue;
      final path = Path()..moveTo(s.first.dx, s.first.dy);
      for (var i = 0; i < s.length - 1; i++) {
        final a = s[i];
        final b = s[i + 1];
        final d = b - a;
        final len = d.distance;
        if (len == 0) continue;
        final nrm = Offset(-d.dy / len, d.dx / len);
        final n = (len / 7).ceil();
        for (var k = 1; k <= n; k++) {
          final base = Offset.lerp(a, b, k / n)!;
          final off = k == n ? 0.0 : (rnd.nextDouble() - 0.5) * 5.2;
          final pt = base + nrm * off;
          path.lineTo(pt.dx, pt.dy);
        }
      }
      canvas.drawPath(path, halo);
      canvas.drawPath(path, core);
    }
  }

  // 6. Relâmpagos ──────────────────────────────────────────────────────
  static _Bolt? _boltAt(double t) {
    if (t < 1.4) return null;
    const period = 2.4;
    final k = (t / period).floor();
    final rnd = math.Random(k * 7919 + 31);
    if (rnd.nextDouble() < 0.2) return null; // alguns ciclos sem raio
    final local = t - k * period - rnd.nextDouble() * 0.5;
    if (local < 0 || local > 0.26) return null;

    // Pisca: forte, falha, e some.
    final double inten;
    if (local < 0.07) {
      inten = 1.0 - local / 0.07 * 0.3;
    } else if (local < 0.12) {
      inten = 0.15;
    } else {
      inten = (1.0 - (local - 0.12) / 0.14).clamp(0.0, 1.0).toDouble();
    }

    // Do anel até um ponto das letras.
    final ang = rnd.nextDouble() * math.pi * 2;
    final start = _c + Offset(math.cos(ang), math.sin(ang)) * (_ringR + 2);
    final s = _strokes[rnd.nextInt(_strokes.length)];
    final seg = rnd.nextInt(s.length - 1);
    final end = Offset.lerp(s[seg], s[seg + 1], rnd.nextDouble())!;

    final main = _jag(start, end, rnd, 16, 4);
    final branches = <List<Offset>>[];
    for (var b = 0; b < 2; b++) {
      final from = main[2 + rnd.nextInt(main.length - 4)];
      final a2 = rnd.nextDouble() * math.pi * 2;
      final to = from + Offset(math.cos(a2), math.sin(a2)) * (14 + rnd.nextDouble() * 14);
      branches.add(_jag(from, to, rnd, 6, 2));
    }
    return _Bolt(main, branches, inten);
  }

  static List<Offset> _jag(
      Offset a, Offset b, math.Random r, double disp, int depth) {
    if (depth == 0) return [a, b];
    final d = b - a;
    final len = d.distance;
    if (len == 0) return [a, b];
    final nrm = Offset(-d.dy / len, d.dx / len);
    final mid = Offset.lerp(a, b, 0.5)! + nrm * ((r.nextDouble() - 0.5) * 2 * disp);
    final left = _jag(a, mid, r, disp * 0.55, depth - 1);
    final right = _jag(mid, b, r, disp * 0.55, depth - 1);
    return [...left, ...right.skip(1)];
  }

  static Path _pathOf(List<Offset> pts) {
    final p = Path()..moveTo(pts.first.dx, pts.first.dy);
    for (final pt in pts.skip(1)) {
      p.lineTo(pt.dx, pt.dy);
    }
    return p;
  }

  void _paintBolt(Canvas canvas, _Bolt bolt) {
    final i = bolt.intensity;

    void draw(List<Offset> pts, double k) {
      final path = _pathOf(pts);
      Paint line(double w, Color c, {double blur = 0}) {
        final p = Paint()
          ..style = PaintingStyle.stroke
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round
          ..strokeWidth = w * k
          ..color = c;
        if (blur > 0) {
          p
            ..blendMode = BlendMode.plus
            ..maskFilter = MaskFilter.blur(BlurStyle.normal, blur);
        }
        return p;
      }

      canvas.drawPath(path, line(7, _a(_electric, 0.55 * i), blur: 6));
      canvas.drawPath(path, line(3, _a(const Color(0xFFBFE9FF), 0.85 * i)));
      canvas.drawPath(path, line(1.3, _a(Colors.white, i)));
    }

    draw(bolt.main, 1.0);
    for (final b in bolt.branches) {
      draw(b, 0.55);
    }

    // Clarão no ponto de impacto.
    canvas.drawCircle(
      bolt.main.last,
      11 * i + 2,
      Paint()
        ..blendMode = BlendMode.plus
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5)
        ..color = _a(Colors.white, 0.85 * i),
    );
  }

  // 7. Brasas e faíscas ─────────────────────────────────────────────
  void _paintEmbers(Canvas canvas, double t, double ignite) {
    final p = Paint()..blendMode = BlendMode.plus;
    final streak = Paint()
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.round
      ..strokeWidth = 1.0
      ..blendMode = BlendMode.plus;

    for (final e in _embers) {
      final u = ((t / e.period) + e.offset) % 1.0;
      final fadeIn = (u * 6).clamp(0.0, 1.0).toDouble();
      final alpha = fadeIn * math.pow(1 - u, 1.4).toDouble() * ignite;
      if (alpha <= 0.01) continue;

      Offset at(double uu) => Offset(
            e.x + math.sin(uu * math.pi * 2 * e.freq + e.phase) * e.amp * uu + uu * e.drift,
            e.y - uu * e.rise,
          );
      final pos = at(u);

      final Color color;
      if (u < 0.35) {
        color = Color.lerp(_cream, const Color(0xFFFFB300), u / 0.35)!;
      } else if (u < 0.7) {
        color = Color.lerp(
            const Color(0xFFFFB300), const Color(0xFFFF5A00), (u - 0.35) / 0.35)!;
      } else {
        color = Color.lerp(
            const Color(0xFFFF5A00), const Color(0xFFC62828), (u - 0.7) / 0.3)!;
      }

      if (e.spark) {
        streak.color = _a(const Color(0xFFFFE082), alpha);
        canvas.drawLine(at((u - 0.05).clamp(0.0, 1.0).toDouble()), pos, streak);
        continue;
      }

      final radius = (e.size * (1 - u * 0.75)).clamp(0.3, 4.0).toDouble();
      p.color = _a(color, alpha * 0.28);
      canvas.drawCircle(pos, radius * 2.6, p);
      p.color = _a(color, alpha * 0.95);
      canvas.drawCircle(pos, radius, p);
    }
  }

  @override
  bool shouldRepaint(covariant _HnFirePainter old) => old.scale != scale;
}