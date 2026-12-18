// Smoke test for npm run dev. Uses a fresh activity in the local fake course.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
try {
  const page=await browser.newPage();
  page.context().setDefaultTimeout(10000);
  page.context().on("page",p=>p.on("pageerror",e=>console.error(e.message)));
  await page.goto("http://localhost:5141");
  await page.fill("#custom","kind=assignment\nrun="+Date.now());
  async function launch(role) {
    const popup=page.waitForEvent("popup");
    await page.click('button[value="'+role+'"]');
    return popup;
  }
  const early=await launch("student");
  await early.getByText(/hasn't set up/).waitFor();
  const teacher=await launch("teacher");
  await teacher.fill('input[name="title"]',"Local listening test");
  await teacher.fill('textarea[name="intro"]',"Listen for the bass.");
  await teacher.getByText("Save assignment").click();
  await teacher.locator("#asgCard").getByText("Listen for the bass.").waitFor();
  const student=await launch("student");
  await student.locator("#asgCard").getByText("Listen for the bass.").waitFor();
  assert.equal(await student.isVisible("#consoleLink"),false);
  await teacher.click("#consoleLink");
  await teacher.locator("#panel").getByText("Local listening test").first().waitFor();
  await teacher.getByText("Students",{exact:true}).click();
  await teacher.getByText("Nora Newcomer").waitFor();
  await teacher.getByText("Grading queue",{exact:true}).click();
  await teacher.locator("#panel").waitFor();
  await teacher.locator('nav a[href="#/settings"]').click();
  await teacher.selectOption('[name="preset"]',"Music technology");
  assert.equal(await teacher.inputValue('[name="theme"]'),"tapedeck");
  await teacher.locator('nav a[href="#/feedback"]').click();
  await teacher.locator("section h2").getByText("Feedback").waitFor();
  await teacher.click("#backLink");
  await teacher.getByText("My maps",{exact:true}).waitFor();
  await page.fill("#custom","kind=maps");
  const maps=await launch("student");
  await maps.getByText("Start a map",{exact:true}).waitFor();
  console.log("PASS both launch buttons, pending, setup, assignment, console tabs and ungraded maps");
} finally {await browser.close();}
