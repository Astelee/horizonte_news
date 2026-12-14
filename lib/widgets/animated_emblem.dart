import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import '../config/badge_3d_config.dart';

/// Emblema animado. Raridade define a moldura: comum/incomum = cristal
/// cósmico, raro/épico = coroa real, lendário/mítico = fênix.
class AnimatedEmblem extends StatefulWidget {
  final MedalSpec spec;
  final double size;
  final bool unlocked;
  final bool animate;
  const AnimatedEmblem({
    super.key,
    required this.spec,
    required this.size,
    this.unlocked = true,
    this.animate = true,
  });

  @override
  State<AnimatedEmblem> createState() => _AnimatedEmblemState();
}

class _AnimatedEmblemState extends State<AnimatedEmblem>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
      vsync: this, duration: const Duration(seconds: 12), value: 0.08);

  void _sync() {
    final run = widget.animate &&
        widget.unlocked &&
        !(MediaQuery.maybeOf(context)?.disableAnimations ?? false);
    if (run && !_c.isAnimating) _c.repeat();
    if (!run) _c.stop();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(AnimatedEmblem old) {
    super.didUpdateWidget(old);
    _sync();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(
        child: CustomPaint(
          size: Size.square(widget.size),
          painter: _EmblemPainter(widget.spec, widget.unlocked, _c),
        ),
      );
}

class _EmblemPainter extends CustomPainter {
  final MedalSpec spec;
  final bool unlocked;
  final Animation<double> anim;
  _EmblemPainter(this.spec, this.unlocked, this.anim) : super(repaint: anim);

  static const _c = Offset(100, 102);

  @override
  void paint(Canvas canvas, Size size) {
    final t = anim.value;
    const tau = math.pi * 2;
    final light = unlocked ? spec.light : const Color(0xFF777777);
    final mid = unlocked ? spec.mid : const Color(0xFF4A4A4A);
    final dark = unlocked ? spec.dark : const Color(0xFF222222);
    final glow = unlocked ? spec.glow : const Color(0xFF333333);
    final metal = Paint()
      ..shader = ui.Gradient.linear(const Offset(40, 30),
          const Offset(160, 170), [light, mid, dark], [0, .5, 1]);
    Paint line(Color c, double w) => Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = w
      ..strokeCap = StrokeCap.round
      ..color = c;
    void turned(double angle, VoidCallback draw, [Offset p = _c]) {
      canvas.save();
      canvas.translate(p.dx, p.dy);
      canvas.rotate(angle);
      canvas.translate(-p.dx, -p.dy);
      draw();
      canvas.restore();
    }

    Path poly(List<double> v) {
      final path = Path()..moveTo(v[0], v[1]);
      for (var i = 2; i < v.length; i += 2) {
        path.lineTo(v[i], v[i + 1]);
      }
      return path..close();
    }

    canvas.scale(size.width / 200);

    // aura pulsante
    final pulse = .5 + .3 * math.sin(t * tau * 6);
    canvas.drawCircle(
        _c,
        98,
        Paint()
          ..shader = ui.Gradient.radial(_c, 98,
              [glow.withOpacity(pulse), glow.withOpacity(0)], [.35, 1]));

    final tier = spec.rarity.index ~/ 2;
    if (tier == 0) {
      // cristal cósmico
      for (var i = 0; i < 8; i++) {
        final top = i.isEven ? 4.0 : 18.0;
        turned(t * tau + i * tau / 8, () {
          canvas.drawPath(
              poly([100, top, 111, top + 28, 100, top + 54, 89, top + 28]),
              metal);
        });
      }
      for (final a in [.52, -.52]) {
        turned(a, () {
          canvas.drawOval(
              Rect.fromCenter(center: _c, width: 172, height: 60),
              line(light.withOpacity(.7), 1.5));
          final p = t * tau * 3 * a.sign;
          canvas.drawCircle(
              _c + Offset(86 * math.cos(p), 30 * math.sin(p)),
              5,
              Paint()..color = light);
        });
      }
    } else if (tier == 1) {
      // coroa real: raios e louros
      for (var i = 0; i < 16; i++) {
        turned(t * tau + i * tau / 16, () {
          canvas.drawPath(
              poly([95, 48, 100, i.isEven ? 6 : 24, 105, 48]), metal);
        });
      }
      for (final s in [1.0, -1.0]) {
        for (var i = 0; i < 6; i++) {
          final a = (25 + i * 22) * math.pi / 180;
          final p = _c + Offset(-s * 66 * math.sin(a), 66 * math.cos(a));
          turned(s * (i * 22 - 35) * math.pi / 180, () {
            canvas.drawOval(
                Rect.fromCenter(center: p, width: 28, height: 13), metal);
          }, p);
        }
      }
    } else {
      // fênix: asas batendo e chama
      final flap = .08 + .08 * math.sin(t * tau * 7);
      for (final s in [1.0, -1.0]) {
        turned(s * flap, () {
          for (var i = 0; i < 5; i++) {
            double x(double d) => 100 - s * d;
            canvas.drawPath(
                Path()
                  ..moveTo(x(30), 92.0 + i * 11)
                  ..quadraticBezierTo(x(78.0 - i * 5), 80.0 + i * 12,
                      x(94.0 - i * 11), 36.0 + i * 20)
                  ..quadraticBezierTo(
                      x(62.0 - i * 4), 76.0 + i * 13, x(26), 82.0 + i * 11)
                  ..close(),
                metal);
          }
        });
      }
      final h = 6 * math.sin(t * tau * 11);
      canvas.drawPath(
          Path()
            ..moveTo(100, 8 - h)
            ..quadraticBezierTo(120, 36, 107, 52)
            ..quadraticBezierTo(124, 46, 121, 30 + h)
            ..quadraticBezierTo(140, 58, 117, 72)
            ..lineTo(83, 72)
            ..quadraticBezierTo(60, 58, 79, 30 - h)
            ..quadraticBezierTo(76, 46, 93, 52)
            ..quadraticBezierTo(82, 34, 100, 8 - h)
            ..close(),
          metal);
    }

    // núcleo
    canvas.drawCircle(_c, 48, Paint()..color = Colors.black);
    canvas.drawCircle(_c, 46, metal);
    canvas.drawCircle(_c, 37, Paint()..color = const Color(0xFF12090A));
    canvas.drawCircle(_c, 37, line(light, 2));
    for (var i = 0; i < 24; i++) {
      final a = i * tau / 24 - t * tau * 2;
      canvas.drawCircle(_c + Offset(math.cos(a), math.sin(a)) * 41.5, 1.3,
          Paint()..color = Colors.white);
    }

    // símbolo flutuando
    final icon = TextPainter(
      textDirection: TextDirection.ltr,
      text: TextSpan(
        text: String.fromCharCode(spec.icon.codePoint),
        style: TextStyle(
          fontSize: 34,
          fontFamily: spec.icon.fontFamily,
          package: spec.icon.fontPackage,
          color: unlocked ? Colors.white : const Color(0xFF777777),
          shadows: [Shadow(color: glow, blurRadius: 10)],
        ),
      ),
    )..layout();
    icon.paint(
        canvas,
        _c -
            Offset(icon.width / 2,
                icon.height / 2 + 2.5 * math.sin(t * tau * 5)));

    if (tier == 1) {
      canvas.drawPath(
          poly([72, 60, 68, 28, 85, 43, 100, 16, 115, 43, 132, 28, 128, 60]),
          metal);
      canvas.drawCircle(
          const Offset(100, 45), 5, Paint()..color = const Color(0xFFE5173F));
      for (final x in [84.0, 116.0]) {
        canvas.drawCircle(
            Offset(x, 51), 3.5, Paint()..color = const Color(0xFF28C8FF));
      }
    }
    if (!unlocked) return;

    // brilho atravessando o núcleo
    final sweep = -40 + 280 * ((t * 4) % 1);
    canvas.save();
    canvas.clipPath(
        Path()..addOval(Rect.fromCircle(center: _c, radius: 46)));
    canvas.drawPath(
        poly([sweep, 50, sweep + 20, 50, sweep - 10, 155, sweep - 30, 155]),
        Paint()..color = Colors.white.withOpacity(.3));
    canvas.restore();

    // faíscas subindo e estrelas piscando
    for (var i = 0; i < 9; i++) {
      final k = (t * 6 + i * .137) % 1;
      canvas.drawCircle(
          Offset(40.0 + i * 15, 180 - (i % 3) * 12 - 70 * k),
          1.5 + i % 3,
          Paint()..color = light.withOpacity(1 - k));
    }
    const stars = [Offset(30, 46), Offset(170, 62), Offset(158, 160)];
    for (var i = 0; i < stars.length; i++) {
      final o = math.max(0.0, math.sin(t * tau * 7 + i * 2));
      final p = stars[i];
      final paint = line(Colors.white.withOpacity(o), 2.5);
      canvas.drawLine(p.translate(0, -8), p.translate(0, 8), paint);
      canvas.drawLine(p.translate(-8, 0), p.translate(8, 0), paint);
    }
  }

  @override
  bool shouldRepaint(_EmblemPainter old) =>
      old.spec.id != spec.id || old.unlocked != unlocked;
}