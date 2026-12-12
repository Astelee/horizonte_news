import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../../config/app_colors.dart';
import '../../../../widgets/app_messenger.dart';
import '../../services/admin_avatar_approval_service.dart';
import '../../services/admin_dashboard_service.dart';
import '../../services/admin_user_service.dart';
import '../../services/admin_news_service.dart';
import '../../services/admin_comment_service.dart';
import '../../services/admin_push_service.dart';
import '../../widgets/admin_push_dialog.dart';
import '../../widgets/dashboard_widgets.dart';

class OverviewTab extends StatefulWidget {
  final AdminDashboardService dashboardService;
  final AdminUserService userService;
  final AdminNewsService newsService;
  final AdminCommentService commentService;
  final AdminAvatarApprovalService avatarApprovalService;
  final VoidCallback onGoToUsers;
  final VoidCallback onGoToBanned;
  final VoidCallback onGoToNews;
  final VoidCallback onGoToComments;
  final VoidCallback onGoToLevels;
  final VoidCallback onGoToAvatarApprovals;
  final VoidCallback onGoToConfig;
  final VoidCallback onGoToAdsBar;

  const OverviewTab({
    required this.dashboardService,
    required this.userService,
    required this.newsService,
    required this.commentService,
    required this.avatarApprovalService,
    required this.onGoToUsers,
    required this.onGoToBanned,
    required this.onGoToNews,
    required this.onGoToComments,
    required this.onGoToLevels,
    required this.onGoToAvatarApprovals,
    required this.onGoToConfig,
    required this.onGoToAdsBar,
    Key? key,
  }) : super(key: key);

  @override
  State<OverviewTab> createState() => _OverviewTabState();
}

class _OverviewTabState extends State<OverviewTab> {
  bool _syncing = false;
  DashboardSnapshot? _data;
  bool _loading = true;

  static const String _promoTitle = 'Seja assinante Horizonte ⭐';
  static const String _promoBody =
      'PRO: 2x XP, sem anúncios, 6 avatares animados e nome '
      'personalizado. ULTRA: 8x XP, 22 avatares animados e tudo do '
      'PRO. Toque e assine!';

  bool _sendingPromo = false;

  Future<void> _sendPremiumPromo() async {
    final msg = await showDialog<AdminPushMessage>(
      context: context,
      builder: (_) => const AdminPushDialog(
        dialogTitle: 'Divulgar assinatura',
        targetInfo: 'Vai para TODOS os inscritos, inclusive quem já é '
            'assinante. Revise o texto antes de enviar.',
        initialTitle: _promoTitle,
        initialBody: _promoBody,
        confirmLabel: 'Enviar para todos',
      ),
    );
    if (msg == null || !mounted) return;

    setState(() => _sendingPromo = true);
    final result = await AdminPushService.sendToAll(
      title: msg.title,
      body: msg.body,
      data: const {'kind': 'premium_promo'},
    );
    if (!mounted) return;
    setState(() => _sendingPromo = false);

    if (result.success) {
      AppMessenger.success(result.message ?? 'Divulgação enviada.');
    } else {
      AppMessenger.error(result.message ?? 'Não foi possível enviar.');
    }
  }

  @override
  void initState() {
    super.initState();
    _loadDashboard();
  }

  Future<void> _loadDashboard() async {
    if (!_loading) setState(() => _loading = true);
    final data = await widget.dashboardService.loadDashboard();
    if (mounted) {
      setState(() {
        _data = data;
        _loading = false;
      });
    }
  }

  Future<void> _syncLevels() async {
    setState(() => _syncing = true);
    try {
      await widget.userService.syncAllUserLevels();
      await _loadDashboard();
      if (mounted) {
        AppMessenger.success('Níveis de todos os usuários sincronizados.');
      }
    } finally {
      if (mounted) setState(() => _syncing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    return Container(
      color: AppColors.backgroundDark,
      child: Builder(
        builder: (context) {
          if (data == null && _loading) {
            return const DashboardSkeleton();
          }
          if (data == null || data.totalUsers == 0) {
            return RefreshIndicator(
              color: AppColors.primaryOrange,
              onRefresh: _loadDashboard,
              child: ListView(
                children: const [
                  SizedBox(height: 120),
                  Icon(Icons.dashboard_customize_rounded,
                      size: 48, color: AppColors.textMuted),
                  SizedBox(height: 12),
                  Center(
                    child: Text(
                      'Ainda não há dados suficientes',
                      style: TextStyle(color: AppColors.textSecondary),
                    ),
                  ),
                ],
              ),
            );
          }

          return RefreshIndicator(
            color: AppColors.primaryOrange,
            onRefresh: _loadDashboard,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
              children: [
                _PublicationsManagementCard(
                  newsService: widget.newsService,
                  onTap: widget.onGoToNews,
                ),
                const SizedBox(height: 22),
                const _SiteVisitorsCard(),
                const SizedBox(height: 22),
                _buildManagementCenter(),
              ],
            ),
          );
        },
      ),
    );
  }

  // ── Central de Gestão ──────────────────────────────────────────
  Widget _buildManagementCenter() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Icon(Icons.grid_view_rounded,
                size: 17, color: AppColors.primaryOrange),
            const SizedBox(width: 8),
            const Text(
              'CENTRAL DE GESTÃO',
              style: TextStyle(
                color: Colors.white,
                fontSize: 15,
                fontWeight: FontWeight.w900,
                letterSpacing: 0.3,
              ),
            ),
          ],
        ),
        const SizedBox(height: 2),
        const Padding(
          padding: EdgeInsets.only(left: 25),
          child: Text(
            'Gerencie todos os recursos do sistema',
            style: TextStyle(
              color: AppColors.textSecondary,
              fontSize: 12,
            ),
          ),
        ),
        const SizedBox(height: 14),

        // Grade 2 colunas — demais recursos
        LayoutBuilder(
          builder: (context, constraints) {
            final twoCols = constraints.maxWidth >= 300;
            final tiles = <Widget>[
              _ManagementTile(
                icon: Icons.people_alt_rounded,
                color: AppColors.primaryOrange,
                title: 'USUÁRIOS',
                subtitle: 'Gerenciar contas, XP, Premium e moderação',
                onTap: widget.onGoToUsers,
              ),
              _AvatarApprovalsManagementTile(
                approvalService: widget.avatarApprovalService,
                onTap: widget.onGoToAvatarApprovals,
              ),
              _ManagementTile(
                icon: Icons.block_rounded,
                color: const Color(0xFFEF5350),
                title: 'SUSPENSOS',
                subtitle: 'Ver e gerenciar usuários banidos',
                onTap: widget.onGoToBanned,
              ),
              _CommentsManagementTile(
                commentService: widget.commentService,
                onTap: widget.onGoToComments,
              ),
              _ManagementTile(
                icon: Icons.auto_awesome_rounded,
                color: const Color(0xFFFFD54F),
                title: 'NÍVEIS & XP',
                subtitle: 'Gerenciar níveis e experiência dos usuários',
                onTap: widget.onGoToLevels,
              ),
              _ManagementTile(
                icon: Icons.settings_rounded,
                color: AppColors.textSecondary,
                title: 'CONFIGURAÇÕES',
                subtitle: 'Configurar o sistema e preferências do painel',
                onTap: widget.onGoToConfig,
              ),
              _ManagementTile(
                icon: Icons.campaign_rounded,
                color: const Color(0xFF66BB6A),
                title: 'BARRA DE ANÚNCIOS',
                subtitle: 'Ativar AdMob, parceria ou desativar na Home',
                onTap: widget.onGoToAdsBar,
              ),
            ];

            if (!twoCols) {
              return Column(
                children: [
                  for (final t in tiles) ...[
                    t,
                    const SizedBox(height: 10),
                  ],
                ],
              );
            }

            return Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                for (final t in tiles)
                  SizedBox(
                    width: (constraints.maxWidth - 10) / 2,
                    child: t,
                  ),
              ],
            );
          },
        ),
        const SizedBox(height: 4),
        // Ações de manutenção (Divulgar assinatura e Sincronizar níveis)
        Align(
          alignment: Alignment.centerRight,
          child: Wrap(
            spacing: 8,
            runSpacing: 8,
            alignment: WrapAlignment.end,
            children: [
              GestureDetector(
                onTap: _sendingPromo ? null : _sendPremiumPromo,
                child: Container(
                  padding: const EdgeInsets.symmetric(
                      horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(10),
                    color: const Color(0xFFF2B705).withOpacity(0.1),
                    border: Border.all(
                        color: const Color(0xFFF2B705).withOpacity(0.3)),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      if (_sendingPromo)
                        const SizedBox(
                          width: 12,
                          height: 12,
                          child: CircularProgressIndicator(
                              strokeWidth: 2, color: Color(0xFFF2B705)),
                        )
                      else
                        const Icon(Icons.workspace_premium_rounded,
                            size: 13, color: Color(0xFFF2B705)),
                      const SizedBox(width: 6),
                      Text(
                        _sendingPromo ? 'Enviando...' : 'Divulgar assinatura',
                        style: const TextStyle(
                          color: Color(0xFFF2B705),
                          fontSize: 10.5,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              _SyncLevelsButton(
                syncing: _syncing,
                onTap: _syncing ? null : _syncLevels,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// AUXILIARES — CENTRAL DE GESTÃO
// ═══════════════════════════════════════════════════════════════════

/// Card principal e maior da Central de Gestão — Publicações.
/// Mostra contagem total e quantas estão em rascunho (aguardando
/// revisão) usando o stream já existente do AdminNewsService.
class _PublicationsManagementCard extends StatelessWidget {
  final AdminNewsService newsService;
  final VoidCallback onTap;

  const _PublicationsManagementCard({
    required this.newsService,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
      stream: newsService.allNewsStream(),
      builder: (context, snapshot) {
        int? total;
        int? pending;
        if (snapshot.hasData) {
          final docs = snapshot.data!.docs;
          total = docs.length;
          pending =
              docs.where((d) => d.data()['status'] == 'rascunho').length;
        }

        return Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(20),
            child: Ink(
              width: double.infinity,
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(20),
                color: const Color(0xFF0A0A0A),
                border: Border.all(
                    color: AppColors.primaryOrange.withOpacity(0.55)),
                boxShadow: [
                  BoxShadow(
                    color: AppColors.primaryOrange.withOpacity(0.18),
                    blurRadius: 28,
                    spreadRadius: -6,
                  ),
                ],
              ),
              child: Row(
                children: [
                  Container(
                    width: 54,
                    height: 54,
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(15),
                      gradient: AppColors.orangeGradient,
                      boxShadow: [
                        BoxShadow(
                          color: AppColors.primaryOrange.withOpacity(0.35),
                          blurRadius: 16,
                        ),
                      ],
                    ),
                    child: const Icon(Icons.dynamic_feed_rounded,
                        color: Colors.white, size: 26),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'PUBLICAÇÕES',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            letterSpacing: 0.4,
                          ),
                        ),
                        const SizedBox(height: 3),
                        const Text(
                          'Criar, editar, revisar e gerenciar notícias',
                          style: TextStyle(
                            color: AppColors.textSecondary,
                            fontSize: 12,
                          ),
                        ),
                        if (total != null) ...[
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              Text(
                                '$total publicada${total == 1 ? '' : 's'}',
                                style: const TextStyle(
                                  color: AppColors.primaryOrangeLight,
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              if (pending != null && pending > 0) ...[
                                const Text('·',
                                    style: TextStyle(
                                        color: AppColors.textMuted,
                                        fontSize: 11)),
                                Text(
                                  '$pending aguardando revisão',
                                  style: const TextStyle(
                                    color: Color(0xFFFFD54F),
                                    fontSize: 11.5,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(width: 6),
                  Icon(Icons.chevron_right_rounded,
                      color: AppColors.primaryOrange.withOpacity(0.85),
                      size: 26),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Card de visitantes do site — contagem do portal (anônima).
///
/// Lê `site_stats/visitors` (só admin lê, ver firestore.rules):
/// visitantes únicos, total de visitas e a data em que a contagem
/// começou (createdAt). Documento inexistente = contagem ainda não
/// começou (mostra 0). Erro de leitura mostra aviso, sem quebrar a aba.
class _SiteVisitorsCard extends StatelessWidget {
  const _SiteVisitorsCard();

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: FirebaseFirestore.instance
          .doc('site_stats/visitors')
          .snapshots(),
      builder: (context, snapshot) {
        int? unique;
        int? total;
        DateTime? startedAt;
        var error = false;
        if (snapshot.hasData && snapshot.data!.exists) {
          final d = snapshot.data!.data() ?? {};
          unique = (d['uniqueVisitors'] as num?)?.toInt() ?? 0;
          total = (d['totalVisits'] as num?)?.toInt() ?? 0;
          startedAt = (d['createdAt'] as Timestamp?)?.toDate();
        } else if (snapshot.hasError) {
          error = true;
        }

        return Container(
          width: double.infinity,
          padding: const EdgeInsets.all(18),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            color: const Color(0xFF0A0A0A),
            border: Border.all(
                color: AppColors.primaryOrange.withOpacity(0.55)),
            boxShadow: [
              BoxShadow(
                color: AppColors.primaryOrange.withOpacity(0.18),
                blurRadius: 28,
                spreadRadius: -6,
              ),
            ],
          ),
          child: Row(
            children: [
              Container(
                width: 54,
                height: 54,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(15),
                  gradient: AppColors.orangeGradient,
                  boxShadow: [
                    BoxShadow(
                      color: AppColors.primaryOrange.withOpacity(0.35),
                      blurRadius: 16,
                    ),
                  ],
                ),
                child: const Icon(Icons.groups_rounded,
                    color: Colors.white, size: 26),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'VISITANTES DO SITE',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 15,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 0.4,
                      ),
                    ),
                    const SizedBox(height: 3),
                    const Text(
                      'Contagem do portal, sem login — só números, sem identificar ninguém',
                      style: TextStyle(
                        color: AppColors.textSecondary,
                        fontSize: 12,
                      ),
                    ),
                    const SizedBox(height: 10),
                    if (error)
                      const Text(
                        'Não foi possível carregar.',
                        style: TextStyle(
                          color: AppColors.textSecondary,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                        ),
                      )
                    else if (unique == null || total == null)
                      const Text(
                        'Carregando…',
                        style: TextStyle(
                          color: AppColors.textSecondary,
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                        ),
                      )
                    else ...[
                      Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                AnimatedCounter(
                                  value: unique,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 20,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                                const Text(
                                  'visitantes únicos',
                                  style: TextStyle(
                                    color: AppColors.textSecondary,
                                    fontSize: 11,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                AnimatedCounter(
                                  value: total,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 20,
                                    fontWeight: FontWeight.w900,
                                  ),
                                ),
                                const Text(
                                  'visitas no total',
                                  style: TextStyle(
                                    color: AppColors.textSecondary,
                                    fontSize: 11,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        startedAt != null
                            ? 'Contagem desde ${DateFormat('dd/MM/yyyy').format(startedAt)}'
                            : 'Contagem ainda não começou',
                        style: const TextStyle(
                          color: AppColors.textSecondary,
                          fontSize: 11,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// Tile padrão da grade 2 colunas da Central de Gestão.
class _ManagementTile extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final Widget? badge;

  const _ManagementTile({
    required this.icon,
    required this.color,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.badge,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(16),
        child: Ink(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            color: const Color(0xFF0A0A0A),
            border: Border.all(color: AppColors.borderDark),
            boxShadow: [
              BoxShadow(
                color: color.withOpacity(0.06),
                blurRadius: 14,
                spreadRadius: -6,
              ),
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: color.withOpacity(0.14),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Icon(icon, color: color, size: 17),
                  ),
                  const Spacer(),
                  if (badge != null) badge!,
                  Icon(Icons.chevron_right_rounded,
                      color: AppColors.textMuted, size: 20),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                title,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 12.5,
                  fontWeight: FontWeight.w800,
                  letterSpacing: 0.2,
                ),
              ),
              const SizedBox(height: 3),
              Text(
                subtitle,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(
                  color: AppColors.textSecondary,
                  fontSize: 10.5,
                  height: 1.25,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Tile de Comentários — igual aos demais, mas com contador ao vivo.
class _CommentsManagementTile extends StatelessWidget {
  final AdminCommentService commentService;
  final VoidCallback onTap;

  const _CommentsManagementTile({
    required this.commentService,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<QuerySnapshot>(
      stream: commentService.allCommentsStream(),
      builder: (context, snapshot) {
        final count = snapshot.hasData ? snapshot.data!.docs.length : null;
        return _ManagementTile(
          icon: Icons.chat_bubble_rounded,
          color: const Color(0xFF9575CD),
          title: 'COMENTÁRIOS',
          subtitle: 'Moderar e gerenciar comentários',
          onTap: onTap,
          badge: (count != null && count > 0)
              ? Container(
                  margin: const EdgeInsets.only(right: 4),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(
                    color: const Color(0xFF9575CD).withOpacity(0.18),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    '$count',
                    style: const TextStyle(
                      color: Color(0xFF9575CD),
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                )
              : null,
        );
      },
    );
  }
}

/// Tile com contador de fotos de perfil aguardando aprovação manual.
class _AvatarApprovalsManagementTile extends StatelessWidget {
  final AdminAvatarApprovalService approvalService;
  final VoidCallback onTap;

  const _AvatarApprovalsManagementTile({
    required this.approvalService,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<QuerySnapshot>(
      stream: approvalService.pendingStream(),
      builder: (context, snapshot) {
        final count = snapshot.hasData ? snapshot.data!.docs.length : null;
        return _ManagementTile(
          icon: Icons.photo_camera_back_rounded,
          color: AppColors.primaryOrange,
          title: 'FOTOS PENDENTES',
          subtitle: 'Aprovar fotos de perfil enviadas pelos usuários',
          onTap: onTap,
          badge: (count != null && count > 0)
              ? Container(
                  margin: const EdgeInsets.only(right: 4),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                  decoration: BoxDecoration(
                    color: AppColors.primaryOrange.withOpacity(0.18),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    '$count',
                    style: const TextStyle(
                      color: AppColors.primaryOrange,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                )
              : null,
        );
      },
    );
  }
}

/// Botão discreto de sincronização de níveis — antes era um dos
/// "chips" de ações rápidas; mantido como ação de manutenção.
class _SyncLevelsButton extends StatelessWidget {
  final bool syncing;
  final VoidCallback? onTap;

  const _SyncLevelsButton({required this.syncing, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(10),
          color: const Color(0xFF66BB6A).withOpacity(0.1),
          border:
              Border.all(color: const Color(0xFF66BB6A).withOpacity(0.3)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (syncing)
              const SizedBox(
                width: 12,
                height: 12,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: Color(0xFF66BB6A)),
              )
            else
              const Icon(Icons.sync_rounded,
                  size: 13, color: Color(0xFF66BB6A)),
            const SizedBox(width: 6),
            Text(
              syncing ? 'Sincronizando...' : 'Sincronizar níveis',
              style: const TextStyle(
                color: Color(0xFF66BB6A),
                fontSize: 10.5,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ),
      ),
    );
  }
}