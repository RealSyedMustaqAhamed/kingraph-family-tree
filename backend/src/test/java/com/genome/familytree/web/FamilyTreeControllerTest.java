package com.genome.familytree.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:",
        "spring.datasource.generate-unique-name=true",
        "kingraph.projects-dir=${java.io.tmpdir}/kingraph-test-projects"
})
class FamilyTreeControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void freshStartIsEmptyAndNewUserBuildsAndEditsOwnTree() throws Exception {
        // Fresh app starts blank (no forced demo template)
        mockMvc.perform(get("/api/graph"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.persons", hasSize(0)));

        // New user adds themselves
        String mePayload = """
                {
                  "fullName": "Zaid Khan",
                  "gender": "MALE",
                  "birthYear": 1998,
                  "relationMode": "ROOT"
                }
                """;
        MvcResult meRes = mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(mePayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.createdPerson.fullName", is("Zaid Khan")))
                .andReturn();

        String zaidId = objectMapper.readTree(meRes.getResponse().getContentAsString())
                .get("createdPerson").get("id").asText();

        // Add father
        String dadPayload = """
                {
                  "fullName": "Imran Khan",
                  "gender": "MALE",
                  "birthYear": 1965,
                  "relationMode": "PARENT_OF",
                  "anchorPersonId": "%s"
                }
                """.formatted(zaidId);
        MvcResult dadRes = mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(dadPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Zaid Khan')].relationshipTitle", hasItem("Son")))
                .andReturn();

        String dadId = objectMapper.readTree(dadRes.getResponse().getContentAsString())
                .get("createdPerson").get("id").asText();

        // Edit all fields of father card (including deathYear, notes, gender/name)
        String updatePayload = """
                {
                  "fullName": "Imran Ahmed Khan",
                  "gender": "MALE",
                  "birthYear": 1964,
                  "deathYear": 2024,
                  "notes": "Civil engineer & grandfather"
                }
                """;
        mockMvc.perform(put("/api/persons/" + dadId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(updatePayload))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.persons[?(@.id=='%s')].fullName".formatted(dadId), hasItem("Imran Ahmed Khan")))
                .andExpect(jsonPath("$.persons[?(@.id=='%s')].birthYear".formatted(dadId), hasItem(1964)))
                .andExpect(jsonPath("$.persons[?(@.id=='%s')].deathYear".formatted(dadId), hasItem(2024)))
                .andExpect(jsonPath("$.persons[?(@.id=='%s')].notes".formatted(dadId), hasItem("Civil engineer & grandfather")));

        // Clear tree resets back to empty
        mockMvc.perform(post("/api/tree/clear"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.persons", hasSize(0)))
                .andExpect(jsonPath("$.edges", hasSize(0)));
    }

    @Test
    void completesMissingCoParentsToResolveGranddaughter() throws Exception {
        // Build Arthur <-> Beatrice -> Clara <-> Daniel -> Elena with missing co-parent edges
        String arthurId = createPerson("Arthur Hayes", "MALE", "ROOT", null);
        String beatriceId = createPerson("Beatrice Hayes", "FEMALE", "SPOUSE_OF", arthurId);
        // Explicitly disable co-parent link to reproduce missing co-parent
        MvcResult claraRes = mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Clara Hayes",
                                  "gender": "FEMALE",
                                  "relationMode": "CHILD_OF",
                                  "anchorPersonId": "%s",
                                  "linkAnchorSpouseAsCoParent": false
                                }
                                """.formatted(beatriceId)))
                .andExpect(status().isCreated())
                .andReturn();
        String claraId = objectMapper.readTree(claraRes.getResponse().getContentAsString())
                .get("createdPerson").get("id").asText();

        String danielId = createPerson("Daniel Brooks", "MALE", "SPOUSE_OF", claraId);
        MvcResult elenaRes = mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Elena Brooks",
                                  "gender": "FEMALE",
                                  "relationMode": "CHILD_OF",
                                  "anchorPersonId": "%s",
                                  "linkAnchorSpouseAsCoParent": false
                                }
                                """.formatted(danielId)))
                .andExpect(status().isCreated())
                .andReturn();
        String elenaId = objectMapper.readTree(elenaRes.getResponse().getContentAsString())
                .get("createdPerson").get("id").asText();

        // Complete missing co-parents
        mockMvc.perform(post("/api/relations/complete-coparents"))
                .andExpect(status().isOk());

        // Now Arthur -> Elena is Granddaughter with 25% DNA
        mockMvc.perform(get("/api/kinship")
                        .param("fromId", arthurId)
                        .param("toId", elenaId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.relationshipTitle", is("Granddaughter")))
                .andExpect(jsonPath("$.geneticSimilarityPct", is(25.0)))
                .andExpect(jsonPath("$.consanguinityDegree", is(2)));
    }

    @Test
    void supportsDualParentsOnChildAndSpouseSiblingAutoLinkOnParent() throws Exception {
        String fatherId = createPerson("Victor Cole", "MALE", "ROOT", null);
        String mother1Id = createPerson("First Spouse", "FEMALE", "SPOUSE_OF", fatherId);
        String mother2Id = createPerson("Hannah Cole", "FEMALE", "SPOUSE_OF", fatherId);

        // Add child specifying BOTH Victor Cole and Hannah Cole explicitly (secondaryParentId)
        MvcResult childARes = mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Maya Cole",
                                  "gender": "FEMALE",
                                  "relationMode": "CHILD_OF",
                                  "anchorPersonId": "%s",
                                  "secondaryParentId": "%s"
                                }
                                """.formatted(fatherId, mother2Id)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Victor Cole')].relationshipTitle", hasItem("Father")))
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Hannah Cole')].relationshipTitle", hasItem("Mother")))
                .andReturn();
        assertNotNull(childARes);

        // Add child specifying Victor Cole and First Spouse
        String childBId = mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "Nora Cole",
                                  "gender": "FEMALE",
                                  "relationMode": "CHILD_OF",
                                  "anchorPersonId": "%s",
                                  "secondaryParentId": "%s"
                                }
                                """.formatted(fatherId, mother1Id)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Maya Cole')].relationshipTitle", hasItem("Half-Sister")))
                .andReturn().getResponse().getContentAsString();
        assertNotNull(childBId);

        // Now test PARENT_OF with linkAsSpouseOfExistingParent + linkToSiblings
        String child1Id = createPerson("Child One", "MALE", "ROOT", null);
        createPerson("Child Two", "FEMALE", "SIBLING_OF", child1Id);
        String existingDadId = createPerson("Existing Dad", "MALE", "PARENT_OF", child1Id);

        mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "fullName": "New Mom",
                                  "gender": "FEMALE",
                                  "relationMode": "PARENT_OF",
                                  "anchorPersonId": "%s",
                                  "linkAsSpouseOfExistingParent": true,
                                  "linkToSiblings": true
                                }
                                """.formatted(child1Id)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Existing Dad')].relationshipTitle", hasItem("Husband")))
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Child One')].relationshipTitle", hasItem("Son")))
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Child Two')].relationshipTitle", hasItem("Daughter")));
    }

    @Test
    void savesLoadsExportsImportsAndAutoBackupsFamilyTreeProjects() throws Exception {
        String p1 = createPerson("Zaid Omar", "MALE", "ROOT", null);
        createPerson("Imran Khan", "MALE", "PARENT_OF", p1);

        // Save named project
        MvcResult saveRes = mockMvc.perform(post("/api/projects")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Sample Family Project",
                                  "description": "Main lineage"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name", is("Sample Family Project")))
                .andExpect(jsonPath("$.memberCount", is(2)))
                .andReturn();
        String projectId = objectMapper.readTree(saveRes.getResponse().getContentAsString()).get("id").asText();

        // Export JSON backup
        String exportedJson = mockMvc.perform(get("/api/projects/export").param("name", "Sample Export"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.persons", hasSize(2)))
                .andReturn().getResponse().getContentAsString();

        // Clear tree -> should automatically create an Auto-Backup!
        mockMvc.perform(post("/api/tree/clear"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.persons", hasSize(0)));

        mockMvc.perform(get("/api/projects"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.autoBackup==true)]", hasSize(1)));

        // Load saved project back -> restores both members & relationship
        mockMvc.perform(post("/api/projects/" + projectId + "/load"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.persons", hasSize(2)))
                .andExpect(jsonPath("$.edges", hasSize(1)));

        // Clear and re-import from JSON file payload
        mockMvc.perform(post("/api/tree/clear")).andExpect(status().isOk());
        mockMvc.perform(post("/api/projects/import")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(exportedJson))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.persons", hasSize(2)))
                .andExpect(jsonPath("$.edges", hasSize(1)));
    }

    private void assertNotNull(Object o) {
        if (o == null) throw new AssertionError("Expected non-null");
    }

    private String createPerson(String name, String gender, String mode, String anchorId) throws Exception {
        String body = """
                {
                  "fullName": "%s",
                  "gender": "%s",
                  "relationMode": "%s",
                  "anchorPersonId": %s
                }
                """.formatted(name, gender, mode, anchorId == null ? "null" : "\"" + anchorId + "\"");
        MvcResult res = mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString())
                .get("createdPerson").get("id").asText();
    }

    @Test
    void loadsOptionalDemoTreeAddsChildAndAutoInfersRelationships() throws Exception {
        MvcResult graphRes = mockMvc.perform(post("/api/demo/reset"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.persons", hasSize(greaterThan(10))))
                .andReturn();

        JsonNode root = objectMapper.readTree(graphRes.getResponse().getContentAsString());
        String aaravId = null;
        String ishaId = null;
        for (JsonNode p : root.get("persons")) {
            if ("Aarav Rao".equals(p.get("fullName").asText())) {
                aaravId = p.get("id").asText();
            }
            if ("Isha Rao".equals(p.get("fullName").asText())) {
                ishaId = p.get("id").asText();
            }
        }

        mockMvc.perform(get("/api/kinship")
                        .param("fromId", aaravId)
                        .param("toId", ishaId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.relationshipTitle", is("2nd Cousin")))
                .andExpect(jsonPath("$.geneticSimilarityPct", is(3.125)));

        String createPayload = """
                {
                  "fullName": "Nila Rao",
                  "gender": "FEMALE",
                  "birthYear": 2025,
                  "relationMode": "CHILD_OF",
                  "anchorPersonId": "%s",
                  "linkAnchorSpouseAsCoParent": true
                }
                """.formatted(aaravId);

        mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.createdPerson.fullName", is("Nila Rao")))
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Aarav Rao')].relationshipTitle", hasItem("Father")))
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Diya Kapoor')].relationshipTitle", hasItem("Mother")))
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Isha Rao')].relationshipTitle", hasItem("2nd Cousin Once Removed")));
    }

    @Test
    void addsStandaloneRootAndSpouseAfterDeletingAncestorsWithoutError() throws Exception {
        MvcResult graphRes = mockMvc.perform(post("/api/demo/reset"))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode root = objectMapper.readTree(graphRes.getResponse().getContentAsString());
        for (JsonNode p : root.get("persons")) {
            String name = p.get("fullName").asText();
            if ("Narayana Rao".equals(name) || "Saraswati Rao".equals(name)) {
                mockMvc.perform(delete("/api/persons/" + p.get("id").asText()))
                        .andExpect(status().isOk());
            }
        }

        String rootPayload = """
                {
                  "fullName": "Daniel Brooks",
                  "gender": "MALE",
                  "birthYear": 1958,
                  "deathYear": null,
                  "notes": "Maternal Grandfather",
                  "relationMode": "ROOT",
                  "anchorPersonId": null,
                  "linkAnchorSpouseAsCoParent": true
                }
                """;
        MvcResult res = mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(rootPayload))
                .andExpect(status().isCreated())
                .andReturn();

        String danielId = objectMapper.readTree(res.getResponse().getContentAsString())
                .get("createdPerson").get("id").asText();

        String spousePayload = """
                {
                  "fullName": "Clara Hayes",
                  "gender": "FEMALE",
                  "birthYear": 1960,
                  "deathYear": null,
                  "notes": null,
                  "relationMode": "SPOUSE_OF",
                  "anchorPersonId": "%s",
                  "linkAnchorSpouseAsCoParent": true
                }
                """.formatted(danielId);

        mockMvc.perform(post("/api/persons")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(spousePayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.createdPerson.fullName", is("Clara Hayes")))
                .andExpect(jsonPath("$.inferredRelationships[?(@.toName=='Daniel Brooks')].relationshipTitle", hasItem("Husband")));
    }
}
