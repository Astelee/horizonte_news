import 'package:flutter/material.dart';

import '../../../config/app_colors.dart';

/// Caixa de recorte LIVRE, usada no recorte de vídeo e de foto.
///
/// Fica por cima do conteúdo (que deve ocupar exatamente o tamanho do
/// widget) e trabalha com um retângulo normalizado ([rect], valores de
/// 0 a 1 relativos ao conteúdo):
/// - arrastar DENTRO da caixa move a caixa para qualquer lugar;
/// - arrastar um CANTO muda largura e altura ao mesmo tempo;
/// - arrastar uma BORDA muda só aquele lado.
/// Não há proporção travada: dá para focar em qualquer canto.
class FreeCropOverlay extends StatefulWidget {
  const FreeCropOverlay({
    Key? key,
    required this.rect,
    required this.onChanged,
    this.minFraction = 0.08,
  }) : super(key: key);

  final Rect rect;
  final ValueChanged<Rect> onChanged;

  /// Menor largura/altura permitida (fração do conteúdo).
  final double minFraction;

  @override
  State<FreeCropOverlay> createState() => _FreeCropOverlayState();
}

enum _Handle { none, move, tl, tr, bl, br, left, right, top, bottom }

class _FreeCropOverlayState extends State<FreeCropOverlay> {
  static const double _corner = 30; // zona de toque dos cantos (px)
  static const double _edge = 22; // zona de toque das bordas (px)

  _Handle _active = _Handle.none;
  late Rect _startRect;
  Offset _accum = Offset.zero;

  Rect _toPx(Rect r, Size size) => Rect.fromLTRB(
        r.left * size.width,
        r.top * size.height,
        r.right * size.width,
        r.bottom * size.height,
      );

  _Handle _hitTest(Offset p, Rect px) {
    bool near(double a, double b, double t) => (a - b).abs() <= t;

    final nl = near(p.dx, px.left, _corner);
    final nr = near(p.dx, px.right, _corner);
    final nt = near(p.dy, px.top, _corner);
    final nb = near(p.dy, px.bottom, _corner);

    if (nl && nt) return _Handle.tl;
    if (nr && nt) return _Handle.tr;
    if (nl && nb) return _Handle.bl;
    if (nr && nb) return _Handle.br;

    final inY = p.dy >= px.top - _edge && p.dy <= px.bottom + _edge;
    final inX = p.dx >= px.left - _edge && p.dx <= px.right + _edge;
    if (near(p.dx, px.left, _edge) && inY) return _Handle.left;
    if (near(p.dx, px.right, _edge) && inY) return _Handle.right;
    if (near(p.dy, px.top, _edge) && inX) return _Handle.top;
    if (near(p.dy, px.bottom, _edge) && inX) return _Handle.bottom;

    if (px.contains(p)) return _Handle.move;
    return _Handle.none;
  }

  void _onPanStart(DragStartDetails d, Size size) {
    _active = _hitTest(d.localPosition, _toPx(widget.rect, size));
    _startRect = widget.rect;
    _accum = Offset.zero;
  }

  void _onPanUpdate(DragUpdateDetails d, Size size) {
    if (_active == _Handle.none || size.width <= 0 || size.height <= 0) return;
    _accum += d.delta;
    final dx = _accum.dx / size.width;
    final dy = _accum.dy / size.height;
    final min = widget.minFraction;
    final r = _startRect;

    double l = r.left, t = r.top, rt = r.right, b = r.bottom;

    switch (_active) {
      case _Handle.move:
        final w = r.width, h = r.height;
        l = (r.left + dx).clamp(0.0, 1.0 - w).toDouble();
        t = (r.top + dy).clamp(0.0, 1.0 - h).toDouble();
        rt = l + w;
        b = t + h;
        break;
      case _Handle.tl:
        l = (r.left + dx).clamp(0.0, r.right - min).toDouble();
        t = (r.top + dy).clamp(0.0, r.bottom - min).toDouble();
        break;
      case _Handle.tr:
        rt = (r.right + dx).clamp(r.left + min, 1.0).toDouble();
        t = (r.top + dy).clamp(0.0, r.bottom - min).toDouble();
        break;
      case _Handle.bl:
        l = (r.left + dx).clamp(0.0, r.right - min).toDouble();
        b = (r.bottom + dy).clamp(r.top + min, 1.0).toDouble();
        break;
      case _Handle.br:
        rt = (r.right + dx).clamp(r.left + min, 1.0).toDouble();
        b = (r.bottom + dy).clamp(r.top + min, 1.0).toDouble();
        break;
      case _Handle.left:
        l = (r.left + dx).clamp(0.0, r.right - min).toDouble();
        break;
      case _Handle.right:
        rt = (r.right + dx).clamp(r.left + min, 1.0).toDouble();
        break;
      case _Handle.top:
        t = (r.top + dy).clamp(0.0, r.bottom - min).toDouble();
        break;
      case _Handle.bottom:
        b = (r.bottom + dy).clamp(r.top + min, 1.0).toDouble();
        break;
      case _Handle.none:
        return;
    }
    widget.onChanged(Rect.fromLTRB(l, t, rt, b));
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, c) {
        final size = Size(c.maxWidth, c.maxHeight);
        return GestureDetector(
          behavior: HitTestBehavior.opaque,
          onPanStart: (d) => _onPanStart(d, size),
          onPanUpdate: (d) => _onPanUpdate(d, size),
          onPanEnd: (_) => _active = _Handle.none,
          onPanCancel: () => _active = _Handle.none,
          child: CustomPaint(
            size: size,
            painter: _CropPainter(_toPx(widget.rect, size)),
          ),
        );
      },
    );
  }
}

class _CropPainter extends CustomPainter {
  _CropPainter(this.crop);
  final Rect crop;

  @override
  void paint(Canvas canvas, Size size) {
    // Escurece tudo que fica fora da área escolhida.
    final outside = Path()
      ..addRect(Offset.zero & size)
      ..addRect(crop)
      ..fillType = PathFillType.evenOdd;
    canvas.drawPath(outside, Paint()..color = Colors.black.withOpacity(0.62));

    // Grade dos terços.
    final grid = Paint()
      ..color = Colors.white.withOpacity(0.28)
      ..strokeWidth = 0.8;
    for (var i = 1; i < 3; i++) {
      final x = crop.left + crop.width * i / 3;
      final y = crop.top + crop.height * i / 3;
      canvas.drawLine(Offset(x, crop.top), Offset(x, crop.bottom), grid);
      canvas.drawLine(Offset(crop.left, y), Offset(crop.right, y), grid);
    }

    // Borda.
    canvas.drawRect(
      crop,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.6
        ..color = AppColors.primaryOrange,
    );

    // Cantos em "L" (alças de redimensionar).
    final corner = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4
      ..strokeCap = StrokeCap.round
      ..color = AppColors.primaryOrange;
    final len = (crop.shortestSide * 0.25).clamp(14.0, 26.0).toDouble();
    void l(Offset a, Offset b, Offset c) {
      canvas.drawPath(
        Path()
          ..moveTo(a.dx, a.dy)
          ..lineTo(b.dx, b.dy)
          ..lineTo(c.dx, c.dy),
        corner,
      );
    }

    l(crop.topLeft + Offset(len, 0), crop.topLeft, crop.topLeft + Offset(0, len));
    l(crop.topRight - Offset(len, 0), crop.topRight,
        crop.topRight + Offset(0, len));
    l(crop.bottomLeft + Offset(len, 0), crop.bottomLeft,
        crop.bottomLeft - Offset(0, len));
    l(crop.bottomRight - Offset(len, 0), crop.bottomRight,
        crop.bottomRight - Offset(0, len));

    // Pontinhos no meio de cada borda.
    final dot = Paint()..color = AppColors.primaryOrange;
    canvas.drawCircle(Offset(crop.center.dx, crop.top), 3.5, dot);
    canvas.drawCircle(Offset(crop.center.dx, crop.bottom), 3.5, dot);
    canvas.drawCircle(Offset(crop.left, crop.center.dy), 3.5, dot);
    canvas.drawCircle(Offset(crop.right, crop.center.dy), 3.5, dot);
  }

  @override
  bool shouldRepaint(covariant _CropPainter old) => old.crop != crop;
}