import SwiftUI

/// The beat after a log. A small toast for XP; a bigger, still-quiet card when
/// the level goes up. It celebrates the act of logging, so it plays the same
/// whatever the calorie number was. Overlay it on home.
///
/// The store owns the reward, its identity (`rewardSequence`) and the toast's
/// 2.6 s timer, so leaving home neither loses the toast nor buzzes it again.
struct RewardMoment: View
{
    @Environment(\.palette) private var p
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(AppStore.self) private var store

    var body: some View {
        ZStack {
            if let reward = store.reward, reward.leveledUp {
                // A modal with no exit animation, like the Expo one.
                p.scrim.ignoresSafeArea()
                    .transition(.asymmetric(insertion: fadeIn, removal: .identity))
                levelCard(reward)
                    .transition(.asymmetric(insertion: popIn, removal: .identity))
                    .zIndex(1)
            }
            if let reward = store.reward, !reward.leveledUp {
                toast(reward)
                    .transition(.asymmetric(insertion: slideIn, removal: slideOut))
            }
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.2), value: store.reward)
        .onChange(of: store.rewardSequence) { _, _ in
            if store.reward != nil {
                Haptic.success()
            }
        }
    }

    // Reanimated's layout animations skip under Reduce Motion; so do these.

    /// FadeIn.duration(180).
    private var fadeIn: AnyTransition {
        reduceMotion ? .identity : .opacity.animation(.easeInOut(duration: 0.18))
    }

    /// Grows in from just under full size, never from nothing: opacity over
    /// 180 ms, scale withSpring { damping 18, stiffness 240 } (Reanimated 4's
    /// default mass is 4).
    private var popIn: AnyTransition {
        reduceMotion ? .identity
            : AnyTransition.scale(scale: 0.92)
                .animation(.interpolatingSpring(mass: 4, stiffness: 240, damping: 18))
                .combined(with: .opacity.animation(.easeInOut(duration: 0.18)))
    }

    /// SlideInDown.springify().damping(18). Taken literally (mass 4, stiffness
    /// 900) that overshoots by 60% of the screen height, so this is a calmer
    /// spring of about the same speed.
    private var slideIn: AnyTransition {
        reduceMotion ? .identity : .move(edge: .bottom).animation(.spring(duration: 0.45, bounce: 0.15))
    }

    /// SlideOutDown.duration(200) on the wrap, FadeOut.duration(160) inside.
    private var slideOut: AnyTransition {
        reduceMotion ? .identity
            : AnyTransition.move(edge: .bottom).animation(.easeInOut(duration: 0.2))
                .combined(with: .opacity.animation(.easeInOut(duration: 0.16)))
    }

    private func toast(_ reward: Reward) -> some View
    {
        VStack {
            Spacer()
            HStack(spacing: space(3)) {
                if reward.xpGained > 0 {
                    Text("+\(reward.xpGained) XP")
                        .font(TypeStyle.label.font.monospacedDigit())
                        .foregroundStyle(p.onGold)
                        .padding(.horizontal, space(3))
                        .padding(.vertical, space(1.5))
                        .background(p.gold, in: RoundedRectangle(cornerRadius: Radius.tag, style: .continuous))
                }
                T(reward.line, .label, color: p.ground)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.vertical, space(3))
            .padding(.leading, space(3))
            .padding(.trailing, space(5))
            .background(p.ink, in: RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
            .lift(p, 2)
            .padding(.horizontal, space(5))
            .padding(.bottom, space(4))
            .accessibilityIdentifier("reward-toast")
        }
        .allowsHitTesting(false)
    }

    private func levelCard(_ reward: Reward) -> some View
    {
        VStack(spacing: 0) {
            Circle().fill(p.gold)
                .frame(width: 72, height: 72)
                .overlay(Mark(size: 34, color: p.ink))
            T("Level \(reward.progress.level)", .display, numeric: true).padding(.top, space(4))
            T("Up from level \(reward.progress.level - 1)", .label, muted: true, numeric: true)
            T(reward.line, .body, muted: true)
                .multilineTextAlignment(.center)
                .padding(.top, space(2))
            NButton("Nice") {
                // Gone at once, like the Expo modal (animationType "none"):
                // no 0.2 s of an invisible card still catching taps.
                var instant = Transaction()
                instant.disablesAnimations = true
                withTransaction(instant) {
                    store.rewardShown()
                }
            }
                .padding(.top, space(6))
                .accessibilityIdentifier("level-up-ok")
        }
        .padding(space(7))
        .frame(maxWidth: 360)
        .background(p.goldSoft, in: RoundedRectangle(cornerRadius: Radius.sheet, style: .continuous))
        .lift(p, 2)
        .padding(space(8))
        // A modal for VoiceOver too: it stays inside the card until "Nice".
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isModal)
        .accessibilityIdentifier("level-up")
    }
}
