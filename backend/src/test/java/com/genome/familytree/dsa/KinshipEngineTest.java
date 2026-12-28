package com.genome.familytree.dsa;

import com.genome.familytree.domain.Gender;
import com.genome.familytree.domain.Person;
import com.genome.familytree.domain.RelationType;
import com.genome.familytree.domain.RelationshipEdge;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class KinshipEngineTest {

    private Person person(String name, Gender gender) {
        Person p = new Person(name, gender, 1980, null, null);
        p.setId(UUID.randomUUID());
        return p;
    }

    private RelationshipEdge edge(Person a, Person b, RelationType type) {
        RelationshipEdge e = new RelationshipEdge(a, b, type);
        e.setId(UUID.randomUUID());
        return e;
    }

    @Test
    void detectsFullVsHalfSiblingsAndWrightsGeneticPct() {
        Person dad = person("Dad", Gender.MALE);
        Person mom1 = person("Mom1", Gender.FEMALE);
        Person mom2 = person("Mom2", Gender.FEMALE);
        Person alice = person("Alice", Gender.FEMALE);
        Person bob = person("Bob", Gender.MALE);
        Person carol = person("Carol", Gender.FEMALE);

        FamilyGraph graph = new FamilyGraph(
                List.of(dad, mom1, mom2, alice, bob, carol),
                List.of(
                        edge(dad, alice, RelationType.PARENT_OF),
                        edge(mom1, alice, RelationType.PARENT_OF),
                        edge(dad, bob, RelationType.PARENT_OF),
                        edge(mom1, bob, RelationType.PARENT_OF),
                        edge(dad, carol, RelationType.PARENT_OF),
                        edge(mom2, carol, RelationType.PARENT_OF)
                )
        );

        KinshipResult fullSib = KinshipEngine.analyze(graph, alice.getId(), bob.getId());
        assertEquals("Brother", fullSib.relationshipTitle());
        assertEquals(50.0, fullSib.geneticSimilarityPct(), 0.01);

        KinshipResult halfSib = KinshipEngine.analyze(graph, alice.getId(), carol.getId());
        assertEquals("Half-Sister", halfSib.relationshipTitle());
        assertEquals(25.0, halfSib.geneticSimilarityPct(), 0.01);
    }

    @Test
    void computesFarCousinsAndTimesRemovedAndWrightPercentage() {
        // 4 generations: Ancestor Couple -> Sibling Branches -> 1st Cousins -> 2nd Cousins -> 2nd Cousin Once Removed
        Person ggpa = person("Great-Grandpa", Gender.MALE);
        Person ggma = person("Great-Grandma", Gender.FEMALE);

        Person gp1 = person("GP1", Gender.MALE);
        Person gp2 = person("GP2", Gender.FEMALE);

        Person p1 = person("P1", Gender.MALE);
        Person p2 = person("P2", Gender.FEMALE);

        Person c1 = person("C1", Gender.MALE);
        Person c2 = person("C2", Gender.FEMALE);

        Person c2Child = person("C2Child", Gender.FEMALE);

        FamilyGraph graph = new FamilyGraph(
                List.of(ggpa, ggma, gp1, gp2, p1, p2, c1, c2, c2Child),
                List.of(
                        edge(ggpa, gp1, RelationType.PARENT_OF),
                        edge(ggma, gp1, RelationType.PARENT_OF),
                        edge(ggpa, gp2, RelationType.PARENT_OF),
                        edge(ggma, gp2, RelationType.PARENT_OF),
                        edge(gp1, p1, RelationType.PARENT_OF),
                        edge(gp2, p2, RelationType.PARENT_OF),
                        edge(p1, c1, RelationType.PARENT_OF),
                        edge(p2, c2, RelationType.PARENT_OF),
                        edge(c2, c2Child, RelationType.PARENT_OF)
                )
        );

        KinshipResult firstCousin = KinshipEngine.analyze(graph, p1.getId(), p2.getId());
        assertEquals("1st Cousin", firstCousin.relationshipTitle());
        assertEquals(12.5, firstCousin.geneticSimilarityPct(), 0.01);

        KinshipResult secondCousin = KinshipEngine.analyze(graph, c1.getId(), c2.getId());
        assertEquals("2nd Cousin", secondCousin.relationshipTitle());
        assertEquals(2, secondCousin.cousinDegree());
        assertEquals(0, secondCousin.timesRemoved());
        assertEquals(3.125, secondCousin.geneticSimilarityPct(), 0.001);

        KinshipResult secondCousinOnceRemoved = KinshipEngine.analyze(graph, c1.getId(), c2Child.getId());
        assertEquals("2nd Cousin Once Removed", secondCousinOnceRemoved.relationshipTitle());
        assertEquals(KinshipCategory.FAR_COUSIN, secondCousinOnceRemoved.category());
        assertEquals(2, secondCousinOnceRemoved.cousinDegree());
        assertEquals(1, secondCousinOnceRemoved.timesRemoved());
        assertEquals(1.5625, secondCousinOnceRemoved.geneticSimilarityPct(), 0.001);
    }

    @Test
    void resolvesInLawsStepRelativesAndCompoundFarAffinityViaBidirectionalBfs() {
        Person vikram = person("Vikram", Gender.MALE);
        Person ananya = person("Ananya", Gender.FEMALE);
        Person karthik = person("Karthik", Gender.MALE);
        Person priya = person("Priya", Gender.FEMALE);
        Person aarav = person("Aarav", Gender.MALE);

        FamilyGraph graph = new FamilyGraph(
                List.of(vikram, ananya, karthik, priya, aarav),
                List.of(
                        edge(vikram, ananya, RelationType.SPOUSE_OF),
                        edge(ananya, karthik, RelationType.SIBLING_OF),
                        edge(karthik, priya, RelationType.PARENT_OF),
                        edge(vikram, aarav, RelationType.PARENT_OF),
                        edge(ananya, aarav, RelationType.PARENT_OF)
                )
        );

        KinshipResult brotherInLaw = KinshipEngine.analyze(graph, vikram.getId(), karthik.getId());
        assertEquals("Brother-in-law", brotherInLaw.relationshipTitle());
        assertEquals(KinshipCategory.IN_LAW, brotherInLaw.category());

        KinshipResult uncle = KinshipEngine.analyze(graph, aarav.getId(), karthik.getId());
        assertEquals("Uncle", uncle.relationshipTitle());

        KinshipResult cousinViaExplicitSibling = KinshipEngine.analyze(graph, aarav.getId(), priya.getId());
        assertEquals("1st Cousin", cousinViaExplicitSibling.relationshipTitle());
    }

    @Test
    void detectsParentCyclesBeforeInsertion() {
        Person gp = person("GP", Gender.MALE);
        Person p = person("P", Gender.MALE);
        Person c = person("C", Gender.MALE);

        FamilyGraph graph = new FamilyGraph(
                List.of(gp, p, c),
                List.of(
                        edge(gp, p, RelationType.PARENT_OF),
                        edge(p, c, RelationType.PARENT_OF)
                )
        );

        assertTrue(graph.wouldCreateParentCycle(c.getId(), gp.getId()));
        assertTrue(graph.wouldCreateParentCycle(gp.getId(), gp.getId()));
        assertFalse(graph.wouldCreateParentCycle(gp.getId(), c.getId()));
    }

    @Test
    void computesLineageSideConsanguinityDegreeAndOffspringInbreeding() {
        Person mgm = person("Maternal Grandma", Gender.FEMALE);
        Person mgp = person("Maternal Grandpa", Gender.MALE);
        Person mom = person("Mom", Gender.FEMALE);
        Person aunt = person("Aunt", Gender.FEMALE);
        Person me = person("Me", Gender.MALE);
        Person cousin = person("Maternal Cousin", Gender.FEMALE);

        FamilyGraph graph = new FamilyGraph(
                List.of(mgm, mgp, mom, aunt, me, cousin),
                List.of(
                        edge(mgm, mom, RelationType.PARENT_OF),
                        edge(mgp, mom, RelationType.PARENT_OF),
                        edge(mgm, aunt, RelationType.PARENT_OF),
                        edge(mgp, aunt, RelationType.PARENT_OF),
                        edge(mom, me, RelationType.PARENT_OF),
                        edge(aunt, cousin, RelationType.PARENT_OF),
                        edge(me, cousin, RelationType.SPOUSE_OF)
                )
        );

        // Direct Maternal Line (mtDNA) to maternal grandmother
        KinshipResult toMgm = KinshipEngine.analyze(graph, me.getId(), mgm.getId());
        assertEquals("Grandmother", toMgm.relationshipTitle());
        assertEquals("Direct Maternal Line (mtDNA)", toMgm.lineageSide());
        assertEquals(2, toMgm.consanguinityDegree());
        assertEquals(25.0, toMgm.geneticSimilarityPct(), 0.01);

        // Consanguineous spouse (1st cousins married) preserves spouse title AND reports 12.5% DNA + 6.25% F
        KinshipResult spouseRes = KinshipEngine.analyze(graph, me.getId(), cousin.getId());
        assertEquals("Wife", spouseRes.relationshipTitle());
        assertEquals(12.5, spouseRes.geneticSimilarityPct(), 0.01);
        assertEquals(6.25, spouseRes.offspringInbreedingPct(), 0.01);
        assertTrue(spouseRes.explanation().contains("1st Cousin"));
    }

    @Test
    void reducesStepGranddaughterCleanlyWhenCoParentMissing() {
        Person arthur = person("Arthur Hayes", Gender.MALE);
        Person beatrice = person("Beatrice Hayes", Gender.FEMALE);
        Person clara = person("Clara Hayes", Gender.FEMALE);
        Person daniel = person("Daniel Brooks", Gender.MALE);
        Person elena = person("Elena Brooks", Gender.FEMALE);

        FamilyGraph graph = new FamilyGraph(
                List.of(arthur, beatrice, clara, daniel, elena),
                List.of(
                        edge(arthur, beatrice, RelationType.SPOUSE_OF),
                        edge(beatrice, clara, RelationType.PARENT_OF),
                        edge(clara, daniel, RelationType.SPOUSE_OF),
                        edge(daniel, elena, RelationType.PARENT_OF)
                )
        );

        KinshipResult unlinked = KinshipEngine.analyze(graph, arthur.getId(), elena.getId());
        assertEquals("Step-daughter's Step-daughter", unlinked.relationshipTitle());
    }
}
