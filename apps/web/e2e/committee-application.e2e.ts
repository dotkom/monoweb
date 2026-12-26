import { generateSessionCookie } from "@auth0/nextjs-auth0/testing"
import { type BrowserContext, expect, test } from "@playwright/test"
import { SignJWT } from "jose"
import { ACCESS_TOKEN_SECRET, SESSION_SECRET, WEB_ORIGIN } from "./environment"

async function signIn(context: BrowserContext, subject: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600
  const accessToken = await new SignJWT()
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setExpirationTime(expiresAt)
    .sign(Buffer.from(ACCESS_TOKEN_SECRET))

  const session = await generateSessionCookie(
    {
      user: {
        sub: subject,
      },
      tokenSet: {
        accessToken,
        expiresAt,
      },
    },
    { secret: SESSION_SECRET }
  )

  await context.addCookies([
    {
      name: "onlineweb_session_web",
      value: session,
      url: WEB_ORIGIN,
      httpOnly: true,
    },
  ])
}

test("an applicant can submit, reopen and edit their own application", async ({ page, context }) => {
  await signIn(context, "applicant")
  await page.goto("/opptak")

  const form = page.locator("main form")
  const next = form.locator('footer button[type="submit"]')
  const dotkom = form.getByRole("checkbox", { name: "Dotkom" })
  const aboutMe = form.getByRole("textbox")
  const backlogLink = page.getByRole("main").getByRole("link", { name: "Backlog" })
  const edit = page.locator('main a[href="/opptak/rediger"]')
  const dialog = page.getByRole("dialog")

  await next.click()
  await page.keyboard.press("End")
  await expect(next).toBeDisabled()

  for (const name of ["Dotkom", "Fagkom", "Backlog"]) {
    await form.getByRole("heading", { name }).click()
  }

  await next.click()

  await form.getByRole("button", { name: "2. år" }).click()
  await expect(next).toBeDisabled()
  await aboutMe.fill("Jeg vil arrangere kurs.")
  await next.click()

  await form.getByRole("button", { name: /manuelt/i }).click()
  await dialog.locator("#availability-start").fill("11:00")
  await dialog.locator("#availability-end").fill("12:00")
  await dialog.locator('button[type="submit"]').click()
  await next.click()

  const promote = form.getByRole("button", { name: "Flytt Fagkom opp" })
  await promote.click()
  await next.click()
  await expect(form.getByText("Jeg vil arrangere kurs.", { exact: true })).toBeVisible()
  await next.click()

  await expect(page).toHaveURL("/opptak/intervjuer", { timeout: 30_000 })
  await page.reload()
  await expect(backlogLink).toBeVisible()
  await edit.click()
  await expect(page).toHaveURL("/opptak/rediger")
  await expect(next).toBeDisabled()
  await expect(form.getByRole("list", { name: "Valgte enten-eller-grupper" }).getByText("Dotkom")).toBeVisible()
  await expect(form.getByRole("list", { name: "Valgte både-og-grupper" }).getByText("Backlog")).toBeVisible()

  const saveSection = dialog.getByRole("button", { name: "Lagre endringer" })
  await form.getByRole("button", { name: "Rediger Enten-eller-grupper" }).click()
  await expect(dialog.getByRole("checkbox", { name: "Dotkom" })).toBeChecked()
  await dialog.getByRole("button", { name: "Avbryt" }).click()
  await expect(dialog).toHaveCount(0)

  await form.getByRole("button", { name: "Rediger Både-og-grupper" }).click()
  await expect(dialog.getByRole("checkbox", { name: "Backlog" })).toBeChecked()
  await expect(saveSection).toBeDisabled()
  await dialog.getByRole("heading", { name: "Backlog" }).click()
  await saveSection.click()
  await expect(dialog).toHaveCount(0)
  await expect(form.getByText("Du har ikke valgt noen både-og-grupper.")).toBeVisible()

  await expect(form.getByText("2. år", { exact: true })).toBeVisible()
  await expect(form.getByText("Jeg vil arrangere kurs.", { exact: true })).toBeVisible()
  await form.getByRole("button", { name: "Rediger Om deg" }).click()
  await expect(dialog.getByRole("textbox")).toHaveValue("Jeg vil arrangere kurs.")
  await expect(saveSection).toBeDisabled()
  await dialog.getByRole("textbox").fill("Jeg vil holde et kurs i TypeScript.")
  await saveSection.click()
  await expect(dialog).toHaveCount(0)

  await form.getByRole("button", { name: "Rediger Tilgjengelighet for intervju" }).click()
  await expect(dialog.getByRole("button", { name: /11:00.*12:00/ })).toBeVisible()
  await dialog.getByRole("button", { name: "Avbryt" }).click()
  await expect(dialog).toHaveCount(0)

  await form.getByRole("button", { name: "Rediger Rekkefølge på grupper" }).click()
  await expect(dialog.getByRole("button", { name: "Flytt Fagkom opp" })).toBeDisabled()
  await dialog.getByRole("button", { name: "Avbryt" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(form.getByText("Jeg vil holde et kurs i TypeScript.", { exact: true })).toBeVisible()
  await next.click()

  await expect(page).toHaveURL("/opptak/intervjuer")
  await page.reload()
  await expect(edit).toBeVisible()
  await expect(backlogLink).toHaveCount(0)
  await edit.click()
  await expect(next).toBeDisabled()
  await form.getByRole("button", { name: "Rediger Både-og-grupper" }).click()
  await expect(dialog.getByRole("checkbox", { name: "Backlog" })).not.toBeChecked()
  await dialog.getByRole("button", { name: "Avbryt" }).click()
  await expect(dialog).toHaveCount(0)
  await expect(form.getByText("Jeg vil holde et kurs i TypeScript.", { exact: true })).toBeVisible()

  await signIn(context, "other-applicant")
  await page.goto("/opptak/rediger")
  await expect(page).toHaveURL("/opptak")
  await next.click()
  await expect(dotkom).not.toBeChecked()
})

test("removing a choice frees a place for another exclusive group", async ({ page, context }) => {
  await signIn(context, "other-applicant")
  await page.goto("/opptak")

  const form = page.locator("main form")
  await form.locator('footer button[type="submit"]').click()

  for (const name of ["Dotkom", "Fagkom", "Bedkom"]) {
    await form.getByRole("heading", { name }).click()
  }

  const appkom = form.getByRole("checkbox", { name: "Appkom" })

  await expect(appkom).toBeDisabled()
  await expect(form.getByRole("checkbox", { name: "Backlog" })).toBeEnabled()
  await page
    .getByRole("main")
    .getByRole("button", { name: /3 valgt/ })
    .click()
  await page.getByRole("button", { name: "Fjern Dotkom" }).click()
  await page.keyboard.press("Escape")

  await expect(form.getByRole("checkbox", { name: "Dotkom" })).not.toBeChecked()
  await expect(appkom).toBeEnabled()
  await form.getByRole("heading", { name: "Appkom" }).click()
  await expect(appkom).toBeChecked()
})
