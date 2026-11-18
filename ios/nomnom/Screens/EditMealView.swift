import SwiftUI
import UIKit

/// Fix a logged meal: its name, its number, or remove it. What you answered
/// when you logged it is shown so you can see where the number came from.
struct EditMealView: View
{
    @Environment(\.palette) private var p
    @Environment(Router.self) private var router
    @Environment(AppStore.self) private var store

    let mealId: String

    @State private var title = ""
    @State private var kcalText = ""
    @State private var busy: EditBusy?
    @State private var problem: String?
    @State private var confirmDelete = false
    @State private var alive = false
    @State private var seeded = false

    var body: some View {
        // Lifetime lives on the outer view: deleting swaps editBody for
        // notFound, which must not count as leaving the screen. A ZStack, not a
        // Group: Group hands its modifiers to each branch, so the swap would fire.
        ZStack {
            if let meal = meal {
                editBody(meal)
            } else {
                notFound
            }
        }
        .onAppear { alive = true }
        .onDisappear {
            alive = false
            router.holding = false
        }
    }

    private var meal: Meal?
    {
        store.today?.meals.first { $0.id == mealId }
    }

    private var notFound: some View
    {
        VStack(alignment: .leading, spacing: 0) {
            NIconButton(icon: .back, label: "Back") { router.back() }
            T("That meal isn’t in today’s log any more.", .body, muted: true)
                .padding(.top, space(6))
            Spacer(minLength: 0)
        }
        .padding(.horizontal, space(5))
        .padding(.top, space(3))
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(p.ground.ignoresSafeArea())
    }

    private func editBody(_ meal: Meal) -> some View
    {
        let photo = Photos.mealPhoto(mealId: meal.id)
        let kcal = Int(kcalText) ?? .min
        let validKcal = (Int(kcalText) != nil) && kcal >= 0 && kcal <= 10_000
        let changed = (title.trimmingCharacters(in: .whitespacesAndNewlines) != meal.title
                       && !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            || (validKcal && kcal != meal.kcal)

        return VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: space(4)) {
                    HStack {
                        NIconButton(icon: .back, label: "Back") {
                            if busy == nil {
                                router.back()
                            }
                        }
                        .disabled(busy != nil)
                        .accessibilityIdentifier("edit-back")
                        Spacer(minLength: 0)
                        T(Fmt.time(meal.occurredAt), .label, muted: true, numeric: true)
                        Spacer(minLength: 0)
                        Color.clear.frame(width: 44, height: 44)
                    }

                    if let photo, let image = UIImage(contentsOfFile: photo.path) {
                        Color.clear
                            .aspectRatio(4 / 3, contentMode: .fit)
                            .overlay {
                                Image(uiImage: image)
                                    .resizable()
                                    .scaledToFill()
                            }
                            .background(p.sunk)
                            .clipShape(RoundedRectangle(cornerRadius: Radius.card, style: .continuous))
                    }

                    VStack(alignment: .leading, spacing: space(2)) {
                        T("Name", .small, muted: true)
                        TextField("", text: $title)
                            .modifier(InputStyle())
                            .accessibilityIdentifier("edit-title")
                            .onChange(of: title) { _, value in
                                // The server's limit is 120 UTF-16 units, as RN's maxLength counts.
                                if value.utf16.count > 120 {
                                    title = value.prefixUTF16(120)
                                }
                            }
                    }

                    VStack(alignment: .leading, spacing: space(2)) {
                        T("Calories", .small, muted: true)
                        TextField("", text: $kcalText)
                            .keyboardType(.numberPad)
                            .font(.fredoka(28).monospacedDigit())
                            .foregroundStyle(p.ink)
                            .tint(p.accent)
                            .padding(.horizontal, space(4))
                            .frame(minHeight: 56, alignment: .leading)
                            .frame(maxWidth: 160, alignment: .leading)
                            .background(p.sunk, in: RoundedRectangle(cornerRadius: Radius.row, style: .continuous))
                            .accessibilityIdentifier("edit-kcal")
                            .onChange(of: kcalText) { _, value in
                                kcalText = value.filter(\.isNumber)
                                if kcalText.count > 5 {
                                    kcalText = String(kcalText.prefix(5))
                                }
                            }
                    }

                    if !meal.answers.isEmpty {
                        VStack(alignment: .leading, spacing: space(1)) {
                            ForEach(meal.answers, id: \.question) { answer in
                                answerLine(question: answer.question, answer: answer.answer)
                            }
                        }
                        .padding(.top, space(2))
                    }

                    if let problem {
                        T(problem, .label, color: p.danger)
                    }
                }
                .padding(.horizontal, space(5))
                .padding(.top, space(3))
                .padding(.bottom, space(8))
            }
            .scrollDismissesKeyboard(.interactively)

            VStack(spacing: space(2)) {
                NButton("Save",
                        icon: .check,
                        loading: busy == .save,
                        disabled: !changed || busy != nil) {
                    save(meal)
                }
                .accessibilityIdentifier("edit-save")
                NButton(confirmDelete ? "Tap again to remove" : "Remove meal",
                        icon: .trash,
                        kind: .danger,
                        loading: busy == .delete,
                        disabled: busy == .save) {
                    remove(meal)
                }
                .accessibilityIdentifier("edit-delete")
            }
            .padding(.horizontal, space(5))
            .padding(.bottom, space(4))
        }
        .background(p.ground.ignoresSafeArea())
        .onAppear {
            seedIfNeeded(meal)
        }
        .onChange(of: busy) { _, next in
            router.holding = next != nil
        }
        .onChange(of: mealId) { _, _ in
            seeded = false
            seedIfNeeded(meal)
        }
    }

    /// One run of text, like RN's nested <T>: a long answer wraps under the question.
    private func answerLine(question: String, answer: String) -> some View
    {
        (Text(question).foregroundStyle(p.inkMuted) + Text(" ") + Text(answer).foregroundStyle(p.ink))
            .type(.small)
    }

    private func seedIfNeeded(_ meal: Meal)
    {
        guard !seeded else {
            return
        }
        title = meal.title
        kcalText = String(meal.kcal)
        seeded = true
    }

    private func save(_ meal: Meal)
    {
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let kcal = Int(kcalText) ?? 0
        let validKcal = (Int(kcalText) != nil) && kcal >= 0 && kcal <= 10_000
        var patch = UpdateMealRequest(title: nil, kcal: nil)
        if !trimmed.isEmpty, trimmed != meal.title {
            patch.title = trimmed
        }
        if validKcal, kcal != meal.kcal {
            patch.kcal = kcal
        }
        Task {
            await run(.save) { () async throws(ApiFailure) in
                let updated = try await API.updateMeal(id: meal.id, patch)
                store.mealChanged(updated)
            }
        }
    }

    private func remove(_ meal: Meal)
    {
        if !confirmDelete {
            confirmDelete = true
            return
        }
        Task {
            await run(.delete) { () async throws(ApiFailure) in
                try await API.deleteMeal(id: meal.id)
                store.mealRemoved(id: meal.id)
                Photos.dropMealPhoto(mealId: meal.id)
            }
        }
    }

    private func run(_ kind: EditBusy, action: @escaping () async throws(ApiFailure) -> Void) async
    {
        busy = kind
        problem = nil
        do {
            try await action()
            // Home refreshes in the background; the screen closes at once.
            Task { _ = try? await store.refreshToday() }
            if alive {
                router.back()
            }
        } catch let error as ApiFailure {
            if error.isUnauthorized {
                router.toSignIn()
                return
            }
            problem = error.message
            busy = nil
        } catch {
            problem = "Couldn't save that."
            busy = nil
        }
    }
}

private enum EditBusy
{
    case save, delete
}
