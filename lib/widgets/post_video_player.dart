import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import '../config/app_colors.dart';
import '../models/post_model.dart';

/// Player de vídeo simples para o vídeo (opcional) de uma matéria.
///
/// Usado em [PostDetailScreen] quando `post.videoUrl` não é nulo/vazio.
/// Não usa `chewie` de propósito — os controles aqui são mínimos
/// (play/pause, mudo, barra de progresso) e já cobrem o caso de uso
/// (vídeo MP4 direto do Cloudinary).
///
/// [frameConfig] controla a caixa em que o vídeo é exibido, com o
/// mesmo enquadramento (preset, zoom, deslocamento) escolhido no editor
/// de notícia — ver [VideoFrameConfig] e [VideoFrameEditor].
class PostVideoPlayer extends StatefulWidget {
  const PostVideoPlayer({
    Key? key,
    required this.videoUrl,
    this.frameConfig = VideoFrameConfig.original,
    this.silent = false,
    this.active,
    this.onPlaying,
  }) : super(key: key);

  /// true = sem o áudio original (a música da matéria acompanha).
  final bool silent;

  /// Só um vídeo toca por vez: quem começa grava o próprio estado aqui.
  final ValueNotifier<Object?>? active;
  final ValueChanged<bool>? onPlaying;

  final String videoUrl;
  final VideoFrameConfig frameConfig;

  @override
  State<PostVideoPlayer> createState() => _PostVideoPlayerState();
}

class _PostVideoPlayerState extends State<PostVideoPlayer> {
  late final VideoPlayerController _controller;
  bool _initialized = false;
  bool _hasError = false;
  bool _muted = false;
  bool _showControls = true;
  bool _wasPlaying = false;

  @override
  void initState() {
    super.initState();
    _muted = widget.silent;
    widget.active?.addListener(_onActive);
    _controller = VideoPlayerController.networkUrl(Uri.parse(widget.videoUrl),
        videoPlayerOptions: VideoPlayerOptions(mixWithOthers: widget.silent))
      ..initialize().then((_) {
        if (!mounted) return;
        if (widget.silent) _controller.setVolume(0);
        setState(() => _initialized = true);
      }).catchError((_) {
        if (!mounted) return;
        setState(() => _hasError = true);
      });
    _controller.addListener(() {
      if (!mounted) return;
      final playing = _controller.value.isPlaying;
      if (playing != _wasPlaying) {
        _wasPlaying = playing;
        if (playing) widget.active?.value = this;
        widget.onPlaying?.call(playing);
      }
      setState(() {});
    });
  }

  void _onActive() {
    if (widget.active?.value != this && _controller.value.isPlaying) {
      _controller.pause();
    }
  }

  @override
  void dispose() {
    widget.active?.removeListener(_onActive);
    _controller.dispose();
    super.dispose();
  }

  void _togglePlay() {
    setState(() {
      if (_controller.value.isPlaying) {
        _controller.pause();
      } else {
        _controller.play();
      }
    });
  }

  void _toggleMute() {
    setState(() {
      _muted = !_muted;
      _controller.setVolume(_muted ? 0 : 1);
    });
  }

  String _formatDuration(Duration d) {
    final minutes = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final seconds = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  @override
  Widget build(BuildContext context) {
    if (_hasError) {
      return Container(
        height: 200,
        margin: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        decoration: BoxDecoration(
          color: AppColors.backgroundElevated,
          borderRadius: BorderRadius.circular(14),
        ),
        child: const Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.videocam_off_rounded,
                color: AppColors.primaryOrange, size: 36),
            SizedBox(height: 8),
            Text(
              'Não foi possível carregar o vídeo',
              style: TextStyle(color: AppColors.textSecondary, fontSize: 13),
            ),
          ],
        ),
      );
    }

    if (!_initialized) {
      return Container(
        height: 200,
        margin: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        decoration: BoxDecoration(
          color: AppColors.backgroundElevated,
          borderRadius: BorderRadius.circular(14),
        ),
        child: const Center(
          child: SizedBox(
            width: 28,
            height: 28,
            child: CircularProgressIndicator(
                color: AppColors.primaryOrange, strokeWidth: 2),
          ),
        ),
      );
    }

    final videoAspectRatio = _controller.value.aspectRatio == 0
        ? 16 / 9
        : _controller.value.aspectRatio;

    final config = widget.frameConfig;
    final isCropped = config.isCropped;

    // Presets fixos e o modo "Livre" (custom) usam a proporção definida
    // em [config]; o modo original segue a proporção real do vídeo, sem
    // cortar nada.
    // Recorte livre: a proporção vem do retângulo escolhido no editor.
    final boxAspectRatio = config.hasFreeCrop
        ? (config.cropWidth! * videoAspectRatio) / config.cropHeight!
        : isCropped
            ? (config.fixedAspectRatio ?? config.customAspectRatio)
            : videoAspectRatio;

    // Quando há corte, aplica o mesmo zoom + deslocamento definidos no
    // editor de enquadramento, para o post exibir exatamente o que foi
    // escolhido na hora de publicar.
    final videoContent = config.hasFreeCrop
        // Recorte livre: amplia o vídeo inteiro de modo que só o
        // retângulo escolhido (em qualquer canto) preencha a caixa.
        ? LayoutBuilder(
            builder: (context, c) {
              final fullW = c.maxWidth / config.cropWidth!;
              final fullH = c.maxHeight / config.cropHeight!;
              return ClipRect(
                child: Stack(
                  clipBehavior: Clip.hardEdge,
                  children: [
                    Positioned(
                      left: -config.cropLeft! * fullW,
                      top: -config.cropTop! * fullH,
                      width: fullW,
                      height: fullH,
                      child: VideoPlayer(_controller),
                    ),
                  ],
                ),
              );
            },
          )
        : isCropped
        ? FittedBox(
            fit: BoxFit.cover,
            child: SizedBox(
              width: videoAspectRatio,
              height: 1,
              child: Transform.scale(
                scale: config.zoom,
                child: Align(
                  alignment: Alignment(config.offsetX, config.offsetY),
                  child: VideoPlayer(_controller),
                ),
              ),
            ),
          )
        : VideoPlayer(_controller);

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: GestureDetector(
          onTap: () => setState(() => _showControls = !_showControls),
          child: AspectRatio(
            aspectRatio: boxAspectRatio,
            child: Stack(
              alignment: Alignment.center,
              fit: StackFit.expand,
              children: [
                videoContent,
                if (_showControls) ...[
                  Container(
                    decoration: const BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: [
                          Color(0x66000000),
                          Colors.transparent,
                          Color(0x99000000),
                        ],
                        stops: [0.0, 0.5, 1.0],
                      ),
                    ),
                  ),
                  GestureDetector(
                    onTap: _togglePlay,
                    child: Center(
                      child: Container(
                        width: 56,
                        height: 56,
                        decoration: BoxDecoration(
                          color: Colors.black.withOpacity(0.45),
                          shape: BoxShape.circle,
                          border: Border.all(
                              color: AppColors.primaryOrange, width: 1.2),
                        ),
                        child: Icon(
                          _controller.value.isPlaying
                              ? Icons.pause_rounded
                              : Icons.play_arrow_rounded,
                          color: Colors.white,
                          size: 30,
                        ),
                      ),
                    ),
                  ),
                  Positioned(
                    left: 10,
                    right: 10,
                    bottom: 8,
                    child: Row(
                      children: [
                        Text(
                          _formatDuration(_controller.value.position),
                          style: const TextStyle(
                              color: Colors.white, fontSize: 11),
                        ),
                        Expanded(
                          child: SliderTheme(
                            data: SliderTheme.of(context).copyWith(
                              trackHeight: 2.5,
                              thumbShape: const RoundSliderThumbShape(
                                  enabledThumbRadius: 5),
                              overlayShape: const RoundSliderOverlayShape(
                                  overlayRadius: 12),
                              activeTrackColor: AppColors.primaryOrange,
                              inactiveTrackColor: Colors.white24,
                              thumbColor: AppColors.primaryOrange,
                            ),
                            child: Slider(
                              min: 0,
                              max: _controller.value.duration.inMilliseconds
                                  .toDouble()
                                  .clamp(1, double.infinity),
                              value: _controller
                                  .value.position.inMilliseconds
                                  .clamp(
                                      0,
                                      _controller.value.duration
                                          .inMilliseconds)
                                  .toDouble(),
                              onChanged: (v) {
                                _controller.seekTo(
                                    Duration(milliseconds: v.round()));
                              },
                            ),
                          ),
                        ),
                        Text(
                          _formatDuration(_controller.value.duration),
                          style: const TextStyle(
                              color: Colors.white, fontSize: 11),
                        ),
                        if (!widget.silent)
                        IconButton(
                          padding: EdgeInsets.zero,
                          constraints: const BoxConstraints(),
                          icon: Icon(
                            _muted
                                ? Icons.volume_off_rounded
                                : Icons.volume_up_rounded,
                            color: Colors.white,
                            size: 18,
                          ),
                          onPressed: _toggleMute,
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}